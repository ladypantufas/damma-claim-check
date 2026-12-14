// Brazilian market block (approved by the team 12/12/2026): finds, with fixed rules and no
// language model, three kinds of numbers in the text and checks them against public data:
// 1. Selic target ("Selic em 13,75%") against Banco Central SGS 432 on the publication date;
// 2. weekly % change of a B3 ticker (sentence or table under a "semana" header) against brapi;
// 3. Ibovespa weekly % change and closing points against brapi (^BVSP);
// 4. minimum wage in R$ ("salário mínimo de R$ 1.621") against Banco Central SGS 1619 in the
//    publication month (added 14/12/2026). An official record of the act itself: weight 1 in CF3.
// Weekly change = last close of the publication week vs. last close before that week's Monday.
// A wrong sign or a value outside tolerance is "inaccurate"; missing data is "inconclusive".
// When the text names its own data source for that number ("Fonte: Investing", "segundo a B3"),
// a value outside tolerance is "differs_from_cited_source" instead (approved 12/12/2026): we cannot
// say the text is wrong, only that our source differs. The report explains what diverges.

import { BCB_ATTRIBUTION, BRAPI_ATTRIBUTION, dailyCloses, MINIMUM_WAGE_SERIES, SELIC_TARGET_SERIES, sgsSeries, type DailyClose } from "./sources";

export type BrMetric = "selic_target" | "weekly_change_pct" | "index_points" | "minimum_wage";
/** "not_checked": left out on purpose (limit of assets per report), not a failure of the method (F21, 13/12/2026). */
export type BrVerdict = "confirmed" | "inaccurate" | "differs_from_cited_source" | "inconclusive" | "not_checked";

export interface BrClaim {
  quote: string;
  metric: BrMetric;
  asset: string; // ticker, ^BVSP, SELIC or MINIMUM_WAGE
  claimed_value: number;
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

export const BR_TOLERANCE = { selic_pp: 0.005, weekly_change_pp: 0.15, index_points_rel: 0.001, minimum_wage_brl: 0.5 };

/** Assets read from the Banco Central SGS (no brapi quota). */
const SGS_ASSETS = ["SELIC", "MINIMUM_WAGE"];
/** "salário mínimo ... R$ 1.621" or "R$ 1.621 ... salário mínimo" in one sentence. */
const MIN_WAGE = /sal[aá]rio[- ]m[ií]nimo[^.!?]{0,80}?R\$\s?(\d{1,2}\.\d{3}(?:,\d{2})?)|R\$\s?(\d{1,2}\.\d{3}(?:,\d{2})?)[^.!?]{0,60}?sal[aá]rio[- ]m[ií]nimo/i;
/** Future or proposed values are predictions, not facts about the publication month. */
const NOT_IN_FORCE = /(?<![\p{L}])(?:deve|dever[aá]|pode|poder[aá]|ser[aá]|vai|ir[aá]|proj\p{L}*|previs\p{L}*|previst\p{L}*|propost\p{L}*|estima\p{L}*|expectativ\p{L}*|pretende|planej\p{L}*|or[cç]amento|PLOA|LDO)(?![\p{L}])/iu;

const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const TICKER = /\b([A-Z]{4}(?:3|4|5|6|11))\b/g;
const PCT = /(-?\d{1,3}(?:,\d{1,2})?)\s*%/;
const FALL = /\b(queda|caiu|cai|recuo|recuou|recuaram|perdeu|desvaloriz\w*|baixa)\b/i;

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

/** Rule-based finder. Each sentence or table row gives at most one claim per metric. */
export function findBrClaims(text: string): BrClaim[] {
  const out: BrClaim[] = [];
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let weeklyTable = false;
  let tableStart = -1;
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
      const selic = /Selic[^.%]{0,60}?(\d{1,2},\d{1,2})\s*%/i.exec(s);
      if (selic && !/\b(deve|pode|projeç|expectativ|estima)\w*/i.test(s)) out.push({ quote: s, metric: "selic_target", asset: "SELIC", claimed_value: num(selic[1]), cited_source: citedSourceIn(s) });
      const wage = MIN_WAGE.exec(s);
      if (wage && !NOT_IN_FORCE.test(s)) out.push({ quote: s, metric: "minimum_wage", asset: "MINIMUM_WAGE", claimed_value: num(wage[1] ?? wage[2]), cited_source: citedSourceIn(s) });
      if (/ibovespa/i.test(s) && /semana/i.test(s)) {
        const p = PCT.exec(s);
        if (p) out.push({ quote: s, metric: "weekly_change_pct", asset: "^BVSP", claimed_value: Math.abs(num(p[1])) * (FALL.test(s) || num(p[1]) < 0 ? -1 : 1), cited_source: citedSourceIn(s) });
      }
      const pts = /(\d{2,3}\.\d{3}(?:,\d{1,2})?)\s*pontos/.exec(s);
      if (pts && (/ibovespa/i.test(s) || out.some((c) => c.asset === "^BVSP"))) out.push({ quote: s, metric: "index_points", asset: "^BVSP", claimed_value: num(pts[1]), cited_source: citedSourceIn(s) });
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
};

/** Verdict outside tolerance: "differs_from_cited_source" when the text names its source, else "inaccurate". */
function divergent(c: BrClaim, our: number, unit: BrDivergence["unit"], tolerance: number, ourSource: string, rounding: [number, number] | null): Pick<BrCheckedClaim, "verdict" | "divergence"> {
  const cited = c.cited_source ?? null;
  const reasons = [...REASONS[c.metric]];
  if (rounding && c.claimed_value >= rounding[0] && c.claimed_value <= rounding[1]) reasons.unshift("The text's value is inside the range explained by price rounding alone.");
  return {
    verdict: cited ? "differs_from_cited_source" : "inaccurate",
    divergence: { text_value: c.claimed_value, our_value: our, difference: round2(c.claimed_value - our), unit, tolerance, cited_source: cited, our_source: ourSource, rounding_range: rounding, possible_reasons_hypothesis: reasons },
  };
}

/** One plain sentence on what diverges, for the report page. */
export function divergenceText(d: BrDivergence): string {
  if (d.unit === "BRL") {
    const brl = (v: number) => `R$ ${v.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const who = d.cited_source ? `The text cites ${d.cited_source}: ${brl(d.text_value)}.` : `The text says ${brl(d.text_value)}.`;
    return `${who} ${d.our_source} gives ${brl(d.our_value)}, a difference of ${brl(Math.abs(d.difference))} (tolerance ${brl(d.tolerance)}). Possible reasons (hypotheses, not checked): ${d.possible_reasons_hypothesis.join(" ")}`;
  }
  const u = d.unit === "pp" ? "%" : d.unit === "points" ? " points" : "% a year";
  const diff = d.unit === "pp" ? `${Math.abs(d.difference)} percentage point(s)` : `${Math.abs(d.difference)}${u}`;
  const who = d.cited_source ? `The text cites ${d.cited_source}: ${d.text_value}${u}.` : `The text says ${d.text_value}${u}.`;
  const rounding = d.rounding_range ? ` Price rounding alone allows ${d.rounding_range[0]}% to ${d.rounding_range[1]}%.` : "";
  return `${who} ${d.our_source} gives ${d.our_value}${u}, a difference of ${diff} (tolerance ${d.tolerance}).${rounding} Possible reasons (hypotheses, not checked): ${d.possible_reasons_hypothesis.join(" ")}`;
}

interface Deps {
  closes?: typeof dailyCloses;
  sgs?: typeof sgsSeries;
}

/** `publishedAt`: ISO time; the day is taken in Brasília time (UTC-3). */
export async function checkBrClaims(claims: BrClaim[], publishedAt: string | null, deps: Deps = {}): Promise<BrCheckedClaim[]> {
  const { closes = dailyCloses, sgs = sgsSeries } = deps;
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
      out.push({ ...base, verdict: "not_checked", detail: `Not checked: at most ${BR_MAX_ASSETS} assets per report on the free data plan.`, data_source: BRAPI_ATTRIBUTION });
      continue;
    }
    if (!day) {
      out.push({ ...base, verdict: "inconclusive", detail: "No publication date, so there is no date to compare with.", data_source: "" });
      continue;
    }
    try {
      if (c.metric === "selic_target") {
        const rows = await sgs(SELIC_TARGET_SERIES, addDays(day, -60), day);
        const v = rows.filter((r) => r.date <= day).at(-1)?.value ?? null;
        if (v === null) out.push({ ...base, verdict: "inconclusive", detail: "No Selic target value found up to the publication date.", data_source: BCB_ATTRIBUTION });
        else {
          const ok = Math.abs(v - c.claimed_value) <= BR_TOLERANCE.selic_pp;
          out.push({ ...base, source_value: v, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, v, "% a year", BR_TOLERANCE.selic_pp, BCB_ATTRIBUTION, null)), detail: `Selic target on ${day}: ${v}% a year (series ${SELIC_TARGET_SERIES}).`, data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      if (c.metric === "minimum_wage") {
        // Monthly series: the value dated the 1st of the publication month is the one in force that day.
        const rows = await sgs(MINIMUM_WAGE_SERIES, addDays(day, -400), day);
        const v = rows.filter((r) => r.date <= day).at(-1)?.value ?? null;
        if (v === null) out.push({ ...base, verdict: "inconclusive", detail: "No minimum wage value found up to the publication date.", data_source: BCB_ATTRIBUTION });
        else {
          const ok = Math.abs(v - c.claimed_value) <= BR_TOLERANCE.minimum_wage_brl;
          out.push({ ...base, source_value: v, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, v, "BRL", BR_TOLERANCE.minimum_wage_brl, BCB_ATTRIBUTION, null)), detail: `National minimum wage in force on ${day}: R$ ${v.toFixed(2)} (series ${MINIMUM_WAGE_SERIES}).`, data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      const cl = await closesOf(c.asset);
      if (c.metric === "index_points") {
        const last = cl.filter((x) => x.date <= day).at(-1);
        if (!last) out.push({ ...base, verdict: "inconclusive", detail: "No Ibovespa close found up to the publication date.", data_source: BRAPI_ATTRIBUTION });
        else {
          const ok = Math.abs(last.close / c.claimed_value - 1) <= BR_TOLERANCE.index_points_rel;
          out.push({ ...base, source_value: last.close, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, last.close, "points", BR_TOLERANCE.index_points_rel, BRAPI_ATTRIBUTION, null)), detail: `Ibovespa close on ${last.date}: ${last.close} points.`, data_source: BRAPI_ATTRIBUTION });
        }
        continue;
      }
      const w = weeklyChange(cl, day);
      if (!w) {
        out.push({ ...base, verdict: "inconclusive", detail: `Not enough daily closes for ${c.asset} around ${day}.`, data_source: BRAPI_ATTRIBUTION });
        continue;
      }
      const pct = Math.round(w.pct * 100) / 100;
      const ok = Math.sign(pct) === Math.sign(c.claimed_value) && Math.abs(pct - c.claimed_value) <= BR_TOLERANCE.weekly_change_pp;
      out.push({
        ...base,
        source_value: pct,
        ...(ok ? { verdict: "confirmed" as const } : divergent(c, pct, "pp", BR_TOLERANCE.weekly_change_pp, BRAPI_ATTRIBUTION, roundingRange(w.from.close, w.to.close))),
        detail: `${c.asset}: close ${w.to.close} on ${w.to.date} vs ${w.from.close} on ${w.from.date}, ${pct}%. "Week" read as the publication week; other definitions can differ slightly.`,
        data_source: BRAPI_ATTRIBUTION,
      });
    } catch (e) {
      out.push({ ...base, verdict: "inconclusive", detail: `Data source failed: ${(e as Error).message}.`, data_source: SGS_ASSETS.includes(c.asset) ? BCB_ATTRIBUTION : BRAPI_ATTRIBUTION });
    }
  }
  return out;
}
