// Coins that have no token contract (they are the base coin of their own chain),
// so a Solana contract address can never identify them. A short fixed list, not a
// search by symbol: many tokens reuse "BTC" or "ETH" in their symbol, and a wrong
// match would compare the claim with another asset. Real case: CoinDesk, 12/12/2026
// (every bitcoin claim came out "ambiguous token").

/** CoinGecko coin id -> names and tickers a text uses for it (lowercase). */
export const NATIVE_COINS: Record<string, string[]> = {
  bitcoin: ["bitcoin", "btc"],
  ethereum: ["ethereum", "ether", "eth"],
  solana: ["solana", "sol"],
  ripple: ["xrp"],
  binancecoin: ["bnb"],
  cardano: ["cardano", "ada"],
  dogecoin: ["dogecoin", "doge"],
  tron: ["tron", "trx"],
  litecoin: ["litecoin", "ltc"],
  "avalanche-2": ["avalanche", "avax"],
};

/** Prefix that marks a CoinGecko coin id where a contract address is expected. */
export const COIN_REF_PREFIX = "coingecko:";

/**
 * CoinGecko id for a mention such as "BTC", "$SOL", "Bitcoin (BTC)" or "o bitcoin".
 * Null when the mention is not exactly one of the listed coins (for example
 * "wrapped bitcoin" or "Bitcoin ETF" stay null: different assets).
 */
export function nativeCoinId(mention: string | null | undefined): string | null {
  if (!mention) return null;
  const s = mention
    .toLowerCase()
    .replace(/[$()]/g, " ")
    .replace(/^\s*(?:o|a|the)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  const words = s.split(" ");
  let found: string | null = null;
  for (const [id, names] of Object.entries(NATIVE_COINS)) {
    // Every word must be a name of the same coin: "Bitcoin BTC" ok, "Bitcoin Cash" no.
    if (words.every((w) => names.includes(w))) {
      if (found && found !== id) return null;
      found = id;
    }
  }
  return found;
}

/** Reference the checker passes where it would pass a contract address. */
export const coinRef = (id: string) => `${COIN_REF_PREFIX}${id}`;
export const coinIdFromRef = (ref: string): string | null => (ref.startsWith(COIN_REF_PREFIX) ? ref.slice(COIN_REF_PREFIX.length) : null);
