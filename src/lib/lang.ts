// Language of a report (14/12/2026, Bianca): content in Portuguese gets a report in Portuguese,
// anything else in English. Decided once, from the analysed text, with a fixed word count (no
// language model), and stored in the report, so the hash and the Solana record cover it.
// Engine sentences use tr(lang, en, pt), the same inline pair the interface uses (src/lib/i18n.tsx).

export type ReportLang = "en" | "pt";

const PT = /(?<![\p{L}])(?:de|do|da|dos|das|que|não|nao|para|com|uma|um|os|as|em|no|na|nos|nas|por|mais|é|são|foi|ao|à|também|está|pelo|pela)(?![\p{L}])/giu;
const EN = /(?<![\p{L}])(?:the|of|and|to|in|is|that|for|with|on|are|was|it|by|this|from|at|be|has|have|will|not)(?![\p{L}])/giu;

export function detectLang(text: string): ReportLang {
  const pt = text.match(PT)?.length ?? 0;
  const en = text.match(EN)?.length ?? 0;
  return pt > en ? "pt" : "en";
}

export const tr = (lang: ReportLang | undefined, en: string, pt: string) => (lang === "pt" ? pt : en);
