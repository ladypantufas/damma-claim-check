// More readings of a post (13/12/2026, approved by Bianca): market numbers about a named
// token, price targets with a deadline. Rules only, no language model.

import { money } from "./parse";

export interface MarketNumber {
  quote: string;
  ticker: string;
  metric: "price" | "market_cap" | "volume_24h" | "pool_liquidity";
  claimed_value: number;
  qualifier: "exact" | "at_least" | "at_most" | "approximate";
}

const METRIC_WORDS: [RegExp, MarketNumber["metric"]][] = [
  [/market ?cap|mcap|mkt ?cap|valor de mercado/i, "market_cap"],
  [/liquidity|liquidez|\bliq\b/i, "pool_liquidity"],
  [/volume|\bvol\b/i, "volume_24h"],
  [/price|preço|trading at|cotad[oa] a|\bat\b|\ba\b/i, "price"],
];

const sentences = (text: string) => text.split(/(?<=[.!?\n;])\s+/);
const names = (s: string, t: string) => new RegExp(`\\$${t}\\b|\\(\\$${t}\\)|\\b${t}\\b`, "i").test(s);

/** "$CAC market cap over $2M", "$SOL at $57": numbers about a token named in the same sentence. */
export function marketNumbers(text: string, tickers: string[]): MarketNumber[] {
  const out: MarketNumber[] = [];
  for (const s of sentences(text)) {
    const ticker = tickers.find((t) => names(s, t));
    if (!ticker) continue;
    for (const m of s.matchAll(/\b(over|above|more than|under|below|less than|about|around|acima de|mais de|abaixo de|menos de|cerca de)?\s*(US|R)?\$\s?(\d[\d.,]*\d|\d)\s?([KMBkmb])?\b/g)) {
      // Market data is in USD: a value in reais is never compared with it.
      if (m[2] === "R") continue;
      const at = m.index ?? 0;
      const before = s.slice(Math.max(0, at - 25), at);
      // A target ("to $300", "vai a") is a prediction, not a market number.
      if (/\b(to|will hit|will reach|vai a|vai para|vai pra|target|alvo)\s*$/i.test(before)) continue;
      const hit = METRIC_WORDS.find(([re]) => re.test(before));
      if (!hit) continue;
      const q = (m[1] ?? "").toLowerCase();
      const qualifier = /over|above|more|acima|mais/.test(q) ? "at_least" : /under|below|less|abaixo|menos/.test(q) ? "at_most" : /about|around|cerca/.test(q) ? "approximate" : "exact";
      out.push({ quote: s.trim(), ticker, metric: hit[1], claimed_value: money(m[3], m[4], m[2] === "US"), qualifier });
    }
  }
  return out;
}

export interface PriceTarget {
  quote: string;
  ticker: string;
  target: number;
  deadline_text: string | null;
  /** Last day of the deadline (UTC), when it can be read. A bare month is an ESTIMATE: its last day. */
  deadline: string | null;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, janeiro: 0, feb: 1, february: 1, fevereiro: 1, fev: 1, mar: 2, march: 2, "março": 2, marco: 2, apr: 3, april: 3, abril: 3, abr: 3,
  may: 4, maio: 4, jun: 5, june: 5, junho: 5, jul: 6, july: 6, julho: 6, aug: 7, august: 7, agosto: 7, ago: 7,
  sep: 8, sept: 8, september: 8, setembro: 8, oct: 9, october: 9, outubro: 9, nov: 10, november: 10, novembro: 10, dec: 11, december: 11, dezembro: 11, dez: 11,
};

export function deadlineOf(text: string, now: Date): string | null {
  const t = text.toLowerCase();
  const year = t.match(/\b(20\d\d)\b/)?.[1];
  for (const w of t.split(/[^\p{L}]+/u)) {
    if (w in MONTHS) {
      const m = MONTHS[w];
      let y = year ? Number(year) : now.getUTCFullYear();
      if (!year && m < now.getUTCMonth()) y += 1; // "by March" said in December: next March
      return new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    }
  }
  return year ? `${year}-12-31` : null;
}

/** "BTC vai a 200k até março", "$SOL to $300 by March": a target, with its deadline when there is one. */
export function priceTargets(text: string, tickers: string[], now: Date): PriceTarget[] {
  const out: PriceTarget[] = [];
  const re = /\$?\b([A-Za-z]{2,10})\b\s+(?:will hit|will reach|to|vai a|vai para|vai pra|chega a|target|alvo de|alvo)\s+(US)?\$?\s?(\d[\d.,]*\d|\d)\s?(k|K|m|M|b|B|mil)?(?![\w%])([^!?\n]*?)(?=[.!?\n](?:\s|$)|$)/g;
  for (const m of text.matchAll(re)) {
    const ticker = m[1].toUpperCase();
    if (!tickers.includes(ticker)) continue;
    const dl = (m[5] ?? "").match(/\b(?:by|before|until|in|até|ate|em)\s+([^,;]+)/i);
    out.push({ quote: m[0].trim(), ticker, target: money(m[3], m[4]?.toLowerCase() === "mil" ? "K" : m[4], !!m[2]), deadline_text: dl ? dl[0].trim() : null, deadline: dl ? deadlineOf(dl[1], now) : null });
  }
  return out;
}
