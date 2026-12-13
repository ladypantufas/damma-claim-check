// Context for opinions and predictions (short comments, 13/12/2026: "BTC vai a 200k").
// A prediction cannot be confirmed or denied today, so it is never rated. The report
// only adds two facts: the token's price on CoinGecko when the report was made, and
// whether the text cites a source. No number is invented: without a token CoinGecko
// can identify, there is no price.

import type { NotCheckable } from "../claims/schema";
import { getMarketAt, type DataSource, type MarketSnapshot } from "../coingecko/market";
import { coinRef, nativeCoinId } from "../coingecko/native";

export interface PredictionContext {
  token: { name: string | null; symbol: string | null; coingecko_id: string | null; contract_address: string | null } | null;
  price_now_usd: number | null;
  price_at: string | null;
  source_cited: boolean;
  /** The words in the text that cite a source, copied from the text. */
  source_evidence: string | null;
  text: string;
  data_sources: DataSource[];
}

// A link, or "fonte:", "source:", "segundo X", "according to", "via @x", "data from".
const SOURCE_RE = /(https?:\/\/\S+|\b(?:fonte|source|sources|dados de|data from|according to|segundo|conforme|de acordo com)\b[:\s]+[^\s,;]+(?:\s+[^\s,;.!?]+){0,3}|\bvia\s+@?\w+)/i;

/** Does the text cite a source? Fixed phrase list, English and Portuguese. */
export function citedSource(text: string): string | null {
  return text.match(SOURCE_RE)?.[0].trim() ?? null;
}

/**
 * Market reference for the token named in a quote: a native coin by name or ticker
 * ("BTC", "$SOL", "bitcoin"), or a token whose contract address is already known
 * (`known` maps uppercase ticker or name to address). Null when none or more than one.
 */
export function tokenRefIn(quote: string, known: (mention: string) => string | null = () => null): string | null {
  const refs = new Set<string>();
  for (const raw of quote.split(/[^\p{L}\p{N}$]+/u)) {
    const w = raw.replace(/^\$/, "");
    if (!w || /^\d/.test(w)) continue;
    // Short lowercase words are ordinary words too ("sol" is "sun" in Portuguese): only "$sol" or "SOL" count.
    const id = !raw.startsWith("$") && w.length <= 4 && w === w.toLowerCase() ? null : nativeCoinId(w);
    if (id) refs.add(coinRef(id));
    else if (raw.startsWith("$") || w === w.toUpperCase()) {
      const addr = known(w);
      if (addr) refs.add(addr);
    }
  }
  return refs.size === 1 ? [...refs][0] : null;
}

type MarketFn = (ref: string, at: Date) => Promise<MarketSnapshot>;

export async function predictionContext(
  item: NotCheckable,
  fullText: string,
  known: (mention: string) => string | null,
  { market = getMarketAt, now = new Date() }: { market?: MarketFn; now?: Date } = {},
): Promise<PredictionContext | null> {
  if (item.reason !== "opinion_or_prediction") return null;
  const evidence = citedSource(item.quote) ?? citedSource(fullText);
  const ref = tokenRefIn(item.quote, known);
  const sourceText = evidence ? `The text cites a source ("${evidence}"); DAMMA did not open it.` : "The text cites no source.";
  if (!ref) {
    return { token: null, price_now_usd: null, price_at: null, source_cited: !!evidence, source_evidence: evidence, data_sources: [],
      text: `Opinion or prediction: it cannot be confirmed or denied today. No single token CoinGecko can identify, so no price is shown. ${sourceText}` };
  }
  const snap = await market(ref, now);
  const price = snap.metrics.price?.value ?? null;
  const at = now.toISOString();
  const name = snap.token.symbol?.toUpperCase() ?? snap.token.name ?? "the token";
  const priceText = price === null
    ? `CoinGecko had no price for ${name} when the report was made.`
    : `${name} price on CoinGecko when the report was made (${at.slice(0, 16).replace("T", " ")} UTC): $${price.toLocaleString("en", { maximumFractionDigits: price < 1 ? 8 : 2 })}.`;
  return {
    token: { name: snap.token.name, symbol: snap.token.symbol, coingecko_id: snap.token.coingecko_id, contract_address: snap.token.contract_address },
    price_now_usd: price,
    price_at: price === null ? null : at,
    source_cited: !!evidence,
    source_evidence: evidence,
    data_sources: snap.sources,
    text: `Opinion or prediction: it cannot be confirmed or denied today. ${priceText} ${sourceText}`,
  };
}
