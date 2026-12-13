// Find a token named in a post by ticker and name (13/12/2026). Exact ticker only; a
// ticker shared by more than one token is never resolved by guessing (scams copy tickers):
// the candidates are shown and the person picks one.

import { cgGet, type Sourced } from "./client";
import { nativeCoinId } from "./native";
import type { DataSource } from "./market";

export interface TokenCandidate {
  ref: string; // "coingecko:<id>" or a Solana address
  name: string;
  symbol: string;
  kind: "coin" | "onchain";
  liquidity_usd: number | null;
  volume_24h_usd: number | null;
  market_cap_rank?: number | null;
  /** Unlisted tokens: when the deepest pool was created (CoinGecko onchain). */
  pool_created_at?: string | null;
}

export interface TokenSearch {
  ticker: string;
  name: string | null;
  status: "identified" | "ambiguous" | "not_found";
  token: TokenCandidate | null;
  candidates: TokenCandidate[];
  how: string;
  data_sources: DataSource[];
}

interface CoinsSearch { coins: { id: string; name: string; symbol: string; market_cap_rank: number | null }[] }
interface PoolsSearch {
  data: { attributes: { name: string; reserve_in_usd: string | null; pool_created_at?: string | null; volume_usd?: { h24?: string | null } }; relationships: { base_token: { data: { id: string } } } }[];
}

const src = (s: Sourced<unknown>): DataSource => ({ endpoint: s.endpoint, queried_at: s.queried_at });
const num = (x: string | null | undefined) => (x == null || Number.isNaN(Number(x)) ? null : Number(x));

export async function searchToken(ticker: string, name: string | null): Promise<TokenSearch> {
  const T = ticker.toUpperCase();
  const base = { ticker: T, name, data_sources: [] as DataSource[] };
  const native = nativeCoinId(T);
  if (native) {
    return { ...base, status: "identified", token: { ref: `coingecko:${native}`, name: native, symbol: T, kind: "coin", liquidity_usd: null, volume_24h_usd: null }, candidates: [], how: "Base coin from DAMMA's fixed list." };
  }
  const query = name ?? T;
  const coins = await cgGet<CoinsSearch>("/search", { query });
  base.data_sources.push(src(coins));
  const pools = await cgGet<PoolsSearch>("/onchain/search/pools", { query, network: "solana" });
  base.data_sources.push(src(pools));

  const found = new Map<string, TokenCandidate>();
  for (const c of coins.data.coins ?? []) {
    if (c.symbol.toUpperCase() === T) found.set(`coingecko:${c.id}`, { ref: `coingecko:${c.id}`, name: c.name, symbol: c.symbol.toUpperCase(), kind: "coin", liquidity_usd: null, volume_24h_usd: null, market_cap_rank: c.market_cap_rank ?? null });
  }
  for (const p of pools.data.data ?? []) {
    const [sym] = p.attributes.name.split(" / ");
    const addr = p.relationships.base_token.data.id.replace(/^solana_/, "");
    if (sym.trim().toUpperCase() !== T) continue;
    const prev = found.get(addr);
    const liq = num(p.attributes.reserve_in_usd);
    // Several pools of the same token: keep the deepest one.
    if (!prev || (liq ?? 0) > (prev.liquidity_usd ?? 0)) {
      found.set(addr, { ref: addr, name: sym.trim(), symbol: T, kind: "onchain", liquidity_usd: liq, volume_24h_usd: num(p.attributes.volume_usd?.h24), pool_created_at: p.attributes.pool_created_at ?? null });
    }
  }
  const candidates = [...found.values()].sort((a, b) => (b.liquidity_usd ?? 0) - (a.liquidity_usd ?? 0));
  const by = name ? `name "${name}" and ticker ${T}` : `ticker ${T}`;
  // A coin CoinGecko ranks by market cap wins when every other token with the ticker is unranked or
  // ranked 10x lower: copies trade in pools and are rarely ranked. Liquidity is NOT used: on 13/12/2026
  // a BONK copy had 9x the pool liquidity of the real BONK. The others stay listed as candidates.
  const ranked = candidates.filter((c) => c.market_cap_rank).sort((a, b) => a.market_cap_rank! - b.market_cap_rank!);
  if (candidates.length > 1 && ranked.length && (ranked.length === 1 || ranked[1].market_cap_rank! >= ranked[0].market_cap_rank! * 10)) {
    return { ...base, status: "identified", token: ranked[0], candidates, how: `Identified by a CoinGecko search for ${by}: ${ranked[0].name} is ranked #${ranked[0].market_cap_rank} by market cap on CoinGecko; the ${candidates.length - 1} other token(s) with this ticker are unranked or ranked far lower (bridged copies or other tokens).` };
  }
  if (candidates.length === 1) return { ...base, status: "identified", token: candidates[0], candidates, how: `Identified by a CoinGecko search for ${by}: one token with this exact ticker.` };
  if (candidates.length === 0) return { ...base, status: "not_found", token: null, candidates, how: `No token with ticker ${T} found on CoinGecko (search for ${by}). Nothing is checked against market data.` };
  return { ...base, status: "ambiguous", token: null, candidates, how: `${candidates.length} tokens use ticker ${T} (search for ${by}). DAMMA does not pick one: choose the right one.` };
}
