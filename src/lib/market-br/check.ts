// Brazilian market block (approved by the team 12/12/2026): finds, with fixed rules and no
// language model, three kinds of numbers in the text and checks them against public data:
// 1. Selic target ("Selic em 13,75%") against Banco Central SGS 432 on the publication date;
// 2. weekly % change of a B3 ticker (sentence or table under a "semana" header) against brapi;
// 3. Ibovespa weekly % change and closing points against brapi (^BVSP).
// Weekly change = last close of the publication week vs. last close before that week's Monday.
// A wrong sign or a value outside tolerance is "inaccurate"; missing data is "inconclusive".

import { BCB_ATTRIBUTION, BRAPI_ATTRIBUTION, dailyCloses, SELIC_TARGET_SERIES, sgsSeries, type DailyClose } from "./sources";

export type BrMetric = "selic_target" | "weekly_change_pct" | "index_points";
export type BrVerdict = "confirmed" | "inaccurate" | "inconclusive";

export interface BrClaim {
  quote: string;
  metric: BrMetric;
  asset: string; // ticker, ^BVSP or SELIC
  claimed_value: number;
}

export interface BrCheckedClaim extends BrClaim {
  verdict: BrVerdict;
  source_value: number | null;
  evidence_strength: "concludes" | "indicates";
  detail: string;
  data_source: string;
}

/** Free brapi plan: 1,000 requests a month. At most this many tickers per report; the rest are listed, not checked. */
export const BR_MAX_ASSETS = 10;

export const BR_TOLERANCE = { selic_pp: 0.005, weekly_change_pp: 0.15, index_points_rel: 0.001 };

const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const TICKER = /\b([A-Z]{4}(?:3|4|5|6|11))\b/g;
const PCT = /(-?\d{1,3}(?:,\d{1,2})?)\s*%/;
const FALL = /\b(queda|caiu|cai|recuo|recuou|recuaram|perdeu|desvaloriz\w*|baixa)\b/i;

/** Rule-based finder. Each sentence or table row gives at most one claim per metric. */
export function findBrClaims(text: string): BrClaim[] {
  const out: BrClaim[] = [];
  const lines = text.split(/\n+/);
  let weeklyTable = false;
  for (const line of lines) {
    if (/varia[cç][aã]o na semana/i.test(line)) {
      weeklyTable = true;
      continue;
    }
    // Table row: "NATU3<TAB>Natura<TAB>3,99%"
    const row = /^([A-Z]{4}(?:3|4|5|6|11))\t[^\t]+\t(-?\d{1,3},\d{1,2})%\s*$/.exec(line.trim());
    if (row && weeklyTable) {
      out.push({ quote: line.trim().replace(/\t/g, " "), metric: "weekly_change_pct", asset: row[1], claimed_value: num(row[2]) });
      continue;
    }
    if (!line.includes("\t")) weeklyTable = false;
    for (const s of line.split(/(?<=[.!?])\s+/)) {
      const selic = /Selic[^.%]{0,60}?(\d{1,2},\d{1,2})\s*%/i.exec(s);
      if (selic && !/\b(deve|pode|projeç|expectativ|estima)\w*/i.test(s)) out.push({ quote: s, metric: "selic_target", asset: "SELIC", claimed_value: num(selic[1]) });
      if (/ibovespa/i.test(s) && /semana/i.test(s)) {
        const p = PCT.exec(s);
        if (p) out.push({ quote: s, metric: "weekly_change_pct", asset: "^BVSP", claimed_value: Math.abs(num(p[1])) * (FALL.test(s) || num(p[1]) < 0 ? -1 : 1) });
      }
      const pts = /(\d{2,3}\.\d{3}(?:,\d{1,2})?)\s*pontos/.exec(s);
      if (pts && (/ibovespa/i.test(s) || out.some((c) => c.asset === "^BVSP"))) out.push({ quote: s, metric: "index_points", asset: "^BVSP", claimed_value: num(pts[1]) });
    }
  }
  // Sentences that name one ticker, a % and "semana" (not table rows, already handled).
  for (const s of text.split(/(?<=[.!?])\s+|\n+/)) {
    const tickers = [...new Set([...s.matchAll(TICKER)].map((m) => m[1]))];
    const p = /(-?\d{1,3},\d{1,2})\s*%/.exec(s);
    if (tickers.length === 1 && p && /na semana/i.test(s) && !/\t/.test(s)) {
      out.push({ quote: s.trim(), metric: "weekly_change_pct", asset: tickers[0], claimed_value: Math.abs(num(p[1])) * (FALL.test(s) || num(p[1]) < 0 ? -1 : 1) });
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
    if (c.asset !== "SELIC" && !assets.includes(c.asset)) assets.push(c.asset);
    if (c.asset !== "SELIC" && assets.indexOf(c.asset) >= BR_MAX_ASSETS) {
      out.push({ ...base, verdict: "inconclusive", detail: `Not checked: at most ${BR_MAX_ASSETS} assets per report on the free data plan.`, data_source: BRAPI_ATTRIBUTION });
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
          out.push({ ...base, source_value: v, evidence_strength: "concludes", verdict: ok ? "confirmed" : "inaccurate", detail: `Selic target on ${day}: ${v}% a year (series ${SELIC_TARGET_SERIES}).`, data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      const cl = await closesOf(c.asset);
      if (c.metric === "index_points") {
        const last = cl.filter((x) => x.date <= day).at(-1);
        if (!last) out.push({ ...base, verdict: "inconclusive", detail: "No Ibovespa close found up to the publication date.", data_source: BRAPI_ATTRIBUTION });
        else {
          const ok = Math.abs(last.close / c.claimed_value - 1) <= BR_TOLERANCE.index_points_rel;
          out.push({ ...base, source_value: last.close, evidence_strength: "concludes", verdict: ok ? "confirmed" : "inaccurate", detail: `Ibovespa close on ${last.date}: ${last.close} points.`, data_source: BRAPI_ATTRIBUTION });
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
        verdict: ok ? "confirmed" : "inaccurate",
        detail: `${c.asset}: close ${w.to.close} on ${w.to.date} vs ${w.from.close} on ${w.from.date}, ${pct}%. "Week" read as the publication week; other definitions can differ slightly.`,
        data_source: BRAPI_ATTRIBUTION,
      });
    } catch (e) {
      out.push({ ...base, verdict: "inconclusive", detail: `Data source failed: ${(e as Error).message}.`, data_source: c.metric === "selic_target" ? BCB_ATTRIBUTION : BRAPI_ATTRIBUTION });
    }
  }
  return out;
}
