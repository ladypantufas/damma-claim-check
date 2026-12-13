// "Check a post" (13/12/2026): short posts from social feeds, any asset. Rules only, no
// language model: the same post always gives the same reading, and it costs nothing.

export interface TradeClaim {
  quote: string;
  side: "sold" | "bought";
  ticker: string;
  claimed_value: number; // USD
}

export interface SinceClaim {
  quote: string;
  ticker: string;
  claimed_pct: number; // signed
  /** What the change is counted from, as written ("the trade date"). */
  since: string;
}

export type PhraseKind = "promotional" | "urgency" | "guarantee";

export interface PromoPhrase {
  quote: string;
  words: string[];
  kinds: PhraseKind[];
}

const MULT: Record<string, number> = { K: 1e3, M: 1e6, MM: 1e6, MI: 1e6, B: 1e9, BI: 1e9, BN: 1e9 };
export const money = (num: string, mult: string | undefined) => {
  const n = Number(num.replace(/,/g, ""));
  return Math.round(n * (mult ? MULT[mult.toUpperCase()] ?? 1 : 1) * 100) / 100;
};

const SIDE: Record<string, TradeClaim["side"]> = { sold: "sold", sells: "sold", sell: "sold", vendeu: "sold", bought: "bought", buys: "bought", buy: "bought", comprou: "bought" };

/** "Sold $130.8M of AMZN, $114.73M of AMD and ...; bought $27.18M of ASML": one claim per ticker. */
export function tradeClaims(text: string): TradeClaim[] {
  const out: TradeClaim[] = [];
  const parts = text.split(/\b(sold|sells|sell|bought|buys|buy|vendeu|comprou)\b/i);
  for (let i = 1; i < parts.length; i += 2) {
    const side = SIDE[parts[i].toLowerCase()];
    // The segment ends at the next sentence.
    const seg = parts[i + 1].split(/[.;!?](?:\s|$)/)[0];
    for (const m of seg.matchAll(/(?:US)?\$\s?([\d,]+(?:\.\d+)?)\s?(K|MM|M|B|BN|bi|mi)?\b\s+(?:of|em|de)\s+\$?([A-Z]{1,5})\b/g)) {
      out.push({ quote: m[0], side, ticker: m[3], claimed_value: money(m[1], m[2]) });
    }
  }
  return out;
}

/** "AMZN is up 1.6% since the trade date". */
export function sinceClaims(text: string): SinceClaim[] {
  const out: SinceClaim[] = [];
  const re = /\$?\b([A-Z]{1,5})\b(?:\s+(?:is|has|was))?\s+(up|down|rose|fell|gained|lost|subiu|caiu)\s+([\d.,]+)%\s+(?:since|desde)\s+([^.;!?\n]+)/g;
  for (const m of text.matchAll(re)) {
    const down = /down|fell|lost|caiu/i.test(m[2]);
    const pct = Number(m[3].replace(",", "."));
    out.push({ quote: m[0].trim(), ticker: m[1], claimed_pct: down ? -pct : pct, since: m[4].trim() });
  }
  return out;
}

// Fixed list, English and Portuguese. Promotional judgments: never rated, never "checked".
export const PHRASE_WORDS: Record<PhraseKind, string[]> = {
  promotional: [
    "legitimate", "legit", "safe", "definitely safe", "trusted", "scam-free", "rug-proof", "to the moon", "moon", "gem", "hidden gem",
    "next 100x", "100x", "1000x", "10x", "huge potential", "early", "great execution", "real community", "deserves",
    "seguro", "legítimo", "confiável", "joia", "vai explodir",
  ],
  urgency: [
    "don't miss", "dont miss", "last chance", "last hours", "only today", "hurry", "before it's too late", "now or never", "claim now", "buy now",
    "não perca", "últimas horas", "só hoje", "corra", "imperdível", "compre agora", "última chance",
  ],
  guarantee: [
    "guaranteed", "guaranteed profit", "no risk", "risk-free", "can't lose", "cant lose", "100% safe", "sure thing", "passive income",
    "garantido", "lucro garantido", "sem risco", "não tem como perder", "renda passiva",
  ],
};
export const PROMO_WORDS = Object.values(PHRASE_WORDS).flat();

const hasWord = (lower: string, w: string) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(lower);

/** Sentences with promotional, urgency or guarantee words, copied from the text. */
export function promoPhrases(text: string): PromoPhrase[] {
  const out: PromoPhrase[] = [];
  for (const s of text.split(/(?<=[.!?\n])\s+|\s+[—–]\s*|[—–]/)) {
    const lower = s.toLowerCase();
    const words = PROMO_WORDS.filter((w) => hasWord(lower, w));
    // "definitely safe" already covers "safe".
    const kept = [...new Set(words.filter((w) => !words.some((o) => o !== w && o.includes(w))))];
    if (!kept.length) continue;
    const kinds = (Object.keys(PHRASE_WORDS) as PhraseKind[]).filter((k) => kept.some((w) => PHRASE_WORDS[k].includes(w)));
    out.push({ quote: s.trim(), words: kept, kinds });
  }
  return out;
}

export const linksIn = (text: string): string[] => [...new Set(text.match(/https?:\/\/[^\s)>\]]+/g) ?? [])];

/** Cashtags and "Name ($TICK)" pairs, as written. */
export function cryptoMentions(text: string): { ticker: string; name: string | null }[] {
  const out = new Map<string, string | null>();
  for (const m of text.matchAll(/(?:([A-Z][\w]*(?:\s+[A-Z][\w]*){0,3})\s+)?\(\$([A-Za-z][A-Za-z0-9]{1,9})\)/g)) out.set(m[2].toUpperCase(), m[1] ?? null);
  for (const m of text.matchAll(/(?:^|[^\w])\$([A-Za-z][A-Za-z0-9]{1,9})\b/g)) if (!out.has(m[1].toUpperCase())) out.set(m[1].toUpperCase(), null);
  return [...out].map(([ticker, name]) => ({ ticker, name }));
}
