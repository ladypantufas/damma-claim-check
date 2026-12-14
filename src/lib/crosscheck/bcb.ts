// Extra cross-checks, outside the official report (14/12/2026, Bianca): "the report is official;
// this view goes to a new tab in the side menu". Nothing here is stored, hashed or registered on
// Solana, and the report never reads it. Rules and Banco Central open data only, no language model:
// - IPCA, 12 months (SGS 13522) and in one named month (SGS 433), in % ;
// - US dollar in R$ against the PTAX selling rate of the publication day (SGS 1).
// SGS is open data (ODbL), no key: https://dadosabertos.bcb.gov.br
// Results are "consistent", "diverges" or "inconclusive". Never "false": only what an official
// record shows next to the number in the text.

import { tr, type ReportLang } from "../lang";
import { BCB_ATTRIBUTION, sgsSeries } from "../market-br/sources";
import { NOT_IN_FORCE } from "../market-br/check";

export const IPCA_12M_SERIES = 13522;
export const IPCA_MONTH_SERIES = 433;
export const PTAX_SELL_SERIES = 1;
/**
 * PTAX is the average of four Banco Central consultations during the day, not the closing quote a
 * text may use. 0.5% counts as consistent (ESTIMATE, 14/12/2026: Bianca found 2% too high). On a
 * volatile day a correct closing quote can fall outside it, so the detail always explains PTAX.
 */
export const PTAX_TOLERANCE_REL = 0.005;

export type CrossMetric = "ipca_12m" | "ipca_month" | "usd_brl";
export type CrossVerdict = "consistent" | "diverges" | "inconclusive";

export interface CrossClaim {
  quote: string;
  metric: CrossMetric;
  claimed_value: number;
  /** Month the text names (YYYY-MM), or null. */
  month: string | null;
}

export interface CrossResult extends CrossClaim {
  verdict: CrossVerdict;
  official_value: number | null;
  /** Date or month of the official record used. */
  official_ref: string | null;
  series: number;
  series_url: string;
  source: string;
  detail: string;
}

type SeriesFn = (code: number, from: string, to: string) => Promise<{ date: string; value: number }[]>;

const MONTHS = ["janeiro", "fevereiro", "mar[cç]o", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTH_RE = new RegExp(`(?<![\\p{L}])(${MONTHS.join("|")})(?:\\s+(?:de\\s+)?(\\d{4}))?(?![\\p{L}])`, "iu");
const IPCA = /(?<![\p{L}])(?:IPCA|infla[cç][aã]o)(?![\p{L}])/iu;
const TWELVE = /(?:12|doze)\s+meses|acumulad\p{L}*\s+(?:em|no|nos)\s+(?:12|doze)|anual(?:izad\p{L}*)?|em\s+um\s+ano/iu;
/** Target, ceiling, expectation and survey numbers are not the measured IPCA. */
const NOT_MEASURED = /(?<![\p{L}])(?:meta|teto|piso|centro|banda|Focus|expectativ\p{L}*|proje\p{L}*)(?![\p{L}])/iu;
const PCT = /(-?\d{1,2}(?:,\d{1,2})?)\s*%/;
const DOLLAR = /(?<![\p{L}])d[oó]lar(?:es)?(?![\p{L}])/iu;
const BRL = /R\$\s?(\d{1,2},\d{2,4})(?!\d)/;

const num = (s: string) => Number(s.replace(",", "."));
const decimals = (s: string) => (s.includes(",") ? s.split(",")[1].length : 0);

function monthOf(sentence: string, publishedAt: string): string | null {
  const m = MONTH_RE.exec(sentence);
  if (!m) return null;
  const idx = MONTHS.findIndex((p) => new RegExp(`^${p}$`, "iu").test(m[1])) + 1;
  const pubY = Number(publishedAt.slice(0, 4));
  const pubM = Number(publishedAt.slice(5, 7));
  const year = m[2] ? Number(m[2]) : idx > pubM ? pubY - 1 : pubY;
  return `${year}-${String(idx).padStart(2, "0")}`;
}

/** Rule-based finder: at most one claim per sentence. */
export function findCrossClaims(text: string, publishedAt: string): CrossClaim[] {
  const out: CrossClaim[] = [];
  for (const s of text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean)) {
    if (NOT_IN_FORCE.test(s)) continue; // predictions and proposals
    const pct = PCT.exec(s);
    if (IPCA.test(s) && pct && !NOT_MEASURED.test(s)) {
      const twelve = TWELVE.test(s);
      const month = monthOf(s, publishedAt);
      if (twelve) out.push({ quote: s, metric: "ipca_12m", claimed_value: num(pct[1]), month });
      else if (month) out.push({ quote: s, metric: "ipca_month", claimed_value: num(pct[1]), month });
      continue; // an IPCA number with no period is left out: we would have to guess the period
    }
    const brl = BRL.exec(s);
    if (DOLLAR.test(s) && brl && !/turismo/i.test(s)) {
      const v = num(brl[1]);
      if (v >= 1 && v <= 20) out.push({ quote: s, metric: "usd_brl", claimed_value: v, month: null });
    }
  }
  return out;
}

const seriesUrl = (code: number) => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json`;
const minusDays = (iso: string, d: number) => new Date(Date.parse(iso.slice(0, 10)) - d * 86_400_000).toISOString().slice(0, 10);
const ymOf = (iso: string) => iso.slice(0, 7);

/** Rounding of the text counts: "4,5%" covers 4,45 to 4,55. */
const ipcaTolerance = (quote: string, value: number) => {
  const raw = PCT.exec(quote)?.[1] ?? String(value);
  return 0.5 * 10 ** -decimals(raw) + 0.005;
};

export async function crossCheckBcb(
  text: string,
  publishedAt: string,
  { series = sgsSeries, lang = "pt" as ReportLang }: { series?: SeriesFn; lang?: ReportLang } = {},
): Promise<CrossResult[]> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const pub = publishedAt.slice(0, 10);
  const fmtPct = (v: number) => `${v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 2 })}%`;
  const fmtBrl = (v: number) => `R$ ${v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  const out: CrossResult[] = [];
  for (const c of findCrossClaims(text, pub)) {
    const code = c.metric === "ipca_12m" ? IPCA_12M_SERIES : c.metric === "ipca_month" ? IPCA_MONTH_SERIES : PTAX_SELL_SERIES;
    const base = { ...c, series: code, series_url: seriesUrl(code), source: BCB_ATTRIBUTION };
    const none = (detail: string): CrossResult => ({ ...base, verdict: "inconclusive", official_value: null, official_ref: null, detail });
    let rows: { date: string; value: number }[];
    try {
      rows =
        c.metric === "usd_brl"
          ? await series(code, minusDays(pub, 7), pub)
          : c.month
            ? await series(code, `${c.month}-01`, `${c.month}-01`)
            : await series(code, `${ymOf(minusDays(pub, 75))}-01`, pub);
    } catch {
      out.push(none(t("Banco Central data could not be read now.", "Não foi possível ler os dados do Banco Central agora.")));
      continue;
    }
    if (c.metric === "usd_brl") {
      const r = rows.filter((x) => x.date <= pub).at(-1);
      if (!r) {
        out.push(none(t("No PTAX rate in the 7 days before the publication.", "Sem cotação PTAX nos 7 dias antes da publicação.")));
        continue;
      }
      const ok = Math.abs(c.claimed_value - r.value) / r.value <= PTAX_TOLERANCE_REL;
      out.push({
        ...base,
        verdict: ok ? "consistent" : "diverges",
        official_value: r.value,
        official_ref: r.date,
        detail: t(
          `PTAX selling rate on ${r.date}: ${fmtBrl(r.value)}. The text says ${fmtBrl(c.claimed_value)}. PTAX is the day's reference average, so a closing quote can differ a little.`,
          `PTAX de venda em ${r.date.split("-").reverse().join("/")}: ${fmtBrl(r.value)}. O texto diz ${fmtBrl(c.claimed_value)}. A PTAX é a média de referência do dia, então a cotação de fechamento pode diferir um pouco.`,
        ),
      });
      continue;
    }
    // IPCA: the named month, or the last two months published before the text (we do not know which one it used).
    const candidates = c.month ? rows.filter((x) => ymOf(x.date) === c.month) : rows.filter((x) => x.date <= pub).slice(-2);
    if (candidates.length === 0) {
      out.push(none(t("No IPCA record for this period yet.", "Ainda não há registro do IPCA para este período.")));
      continue;
    }
    const tol = ipcaTolerance(c.quote, c.claimed_value);
    const hit = candidates.find((x) => Math.abs(x.value - c.claimed_value) <= tol);
    const shown = hit ?? candidates.at(-1)!;
    const label = (x: { date: string; value: number }) => `${ymOf(x.date).split("-").reverse().join("/")}: ${fmtPct(x.value)}`;
    const name = c.metric === "ipca_12m" ? t("IPCA over 12 months", "IPCA em 12 meses") : t("monthly IPCA", "IPCA do mês");
    out.push({
      ...base,
      verdict: hit ? "consistent" : "diverges",
      official_value: shown.value,
      official_ref: ymOf(shown.date),
      detail: hit
        ? t(`${name} in ${label(hit)}. The text says ${fmtPct(c.claimed_value)}.`, `${name} em ${label(hit)}. O texto diz ${fmtPct(c.claimed_value)}.`)
        : t(
            `${name} in ${candidates.map(label).join(" and ")}. The text says ${fmtPct(c.claimed_value)}.`,
            `${name} em ${candidates.map(label).join(" e ")}. O texto diz ${fmtPct(c.claimed_value)}.`,
          ),
    });
  }
  return out;
}
