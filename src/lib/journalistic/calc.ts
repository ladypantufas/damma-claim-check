// Calculator of the journalistic block (15/12/2026, Bianca): checks the arithmetic the text itself
// states, such as "de R$ 19,90 para R$ 27,90 (alta de 40,2%)". It needs no search and no outside
// source: it only says whether the text's own numbers add up. It never confirms that a price is
// real; that still needs a record of the act (CF3). Rules only, no language model.

import { tr, type ReportLang } from "../lang";

export interface Calculation {
  /** Value before and after, as written in the text (same currency). */
  from: number;
  to: number;
  /** Change the text states, in % (sign from the words when there are any). */
  stated_pct: number;
  /** Change computed from the two values, in %, rounded to 2 decimals. */
  computed_pct: number;
  consistent: boolean;
  detail: string;
}

const MONEY = String.raw`(?:R\$|US\$|\$|€)\s?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const SCALE = String.raw`(?:\s*(mil|milh(?:[aã]o|[oõ]es)|bilh(?:[aã]o|[oõ]es)|thousand|million|billion))?`;
/** "de R$ 19,90 para R$ 27,90", "from $10 to $12", "passa de ... para ...". */
const FROM_TO = new RegExp(String.raw`(?:de|from)\s+${MONEY}${SCALE}\s+(?:para|a|to)\s+${MONEY}${SCALE}`, "iu");
const PCT = /(-?\d{1,4}(?:[.,]\d{1,2})?)\s*%/u;
const UP = /(?<![\p{L}])(?:alta|aumento|reajuste|acr[eé]scimo|subiu|sobe|subir|cresceu|valoriza\p{L}*|up|rise|rose|increase\p{L}*|jump\p{L}*|hike)(?![\p{L}])/iu;
const DOWN = /(?<![\p{L}])(?:queda|redu[cç][aã]o|caiu|cai|recuo|recuou|desconto|baixa|desvaloriza\p{L}*|down|fall|fell|drop\p{L}*|cut|decrease\p{L}*)(?![\p{L}])/iu;

const scaleOf = (s: string | undefined) =>
  !s ? 1 : /^(?:mil|thousand)$/i.test(s) ? 1e3 : /^(?:milh|million)/i.test(s) ? 1e6 : 1e9;

/** "19,90", "1.234,56", "1,234.56", "27.90" to a number: a separator followed by 1 or 2 digits at the end is the decimal mark. */
function money(raw: string): number {
  const dec = /[.,](\d{1,2})$/.exec(raw);
  const int = (dec ? raw.slice(0, -dec[0].length) : raw).replace(/[.,]/g, "");
  return Number(dec ? `${int}.${dec[1]}` : int);
}

const pctNumber = (raw: string) => Number(raw.replace(",", "."));
const decimalsOf = (raw: string) => (/[.,](\d+)$/.exec(raw)?.[1].length ?? 0);

/** One calculation per sentence, or null when the sentence has no "from X to Y ... Z%". */
export function calculationIn(sentence: string, lang: ReportLang = "en"): Calculation | null {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const m = FROM_TO.exec(sentence);
  if (!m) return null;
  const rest = sentence.slice((m.index ?? 0) + m[0].length);
  const before = sentence.slice(0, m.index ?? 0);
  const p = PCT.exec(rest) ?? PCT.exec(before);
  if (!p) return null;
  const from = money(m[1]) * scaleOf(m[2]);
  const to = money(m[3]) * scaleOf(m[4]);
  if (!(from > 0) || !Number.isFinite(to)) return null;
  const computed = Math.round(((to / from - 1) * 100) * 100) / 100;
  const magnitude = Math.abs(pctNumber(p[1]));
  const sign = pctNumber(p[1]) < 0 || (DOWN.test(sentence) && !UP.test(sentence)) ? -1 : UP.test(sentence) && !DOWN.test(sentence) ? 1 : Math.sign(computed) || 1;
  const stated = sign * magnitude;
  // Rounding of the text counts: "40,2%" covers 40,15% to 40,25%.
  const tol = 0.5 * 10 ** -decimalsOf(p[1]) + 0.01;
  const consistent = Math.abs(stated - computed) <= tol;
  const fmt = (v: number) => v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 2 });
  const cash = (v: number) => v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (v: number) => `${v > 0 ? "+" : ""}${fmt(v)}%`;
  return {
    from,
    to,
    stated_pct: stated,
    computed_pct: computed,
    consistent,
    detail: consistent
      ? t(`The text's own numbers add up: from ${cash(from)} to ${cash(to)} is ${signed(computed)}, and the text says ${signed(stated)}.`, `A conta do próprio texto fecha: de ${cash(from)} para ${cash(to)} dá ${signed(computed)}, e o texto diz ${signed(stated)}.`)
      : t(`The text's own numbers do not add up: from ${cash(from)} to ${cash(to)} is ${signed(computed)}, but the text says ${signed(stated)}.`, `A conta do próprio texto não fecha: de ${cash(from)} para ${cash(to)} dá ${signed(computed)}, mas o texto diz ${signed(stated)}.`),
  };
}
