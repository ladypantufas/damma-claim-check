// High-level CoinGecko functions used by the claim checker:
// resolve a Solana token, read its market data at a given time,
// and read its official links.

import { cgGet, CoinGeckoError, type Sourced } from "./client";
import { coinIdFromRef } from "./native";
import { PRICE_RANGE_LOOKBACK_SECONDS } from "../check/tolerances";
import {
  candleContaining,
  nearestPoint,
  rangeAround,
  volumeInWindow,
  type Candle,
  type Observation,
} from "./series";

const HOUR = 3600;
const DAY = 24 * HOUR;
/** Search window around the requested time for coin history (hourly data). */
const COIN_WINDOW_SEC = 3 * HOUR;

export interface DataSource {
  endpoint: string;
  queried_at: string;
}

export interface ResolvedToken {
  /** Null for coins without a token contract (bitcoin, ether...), found by CoinGecko id. */
  contract_address: string | null;
  /** "coin": listed on CoinGecko; "onchain": only tracked through DEX pools. */
  kind: "coin" | "onchain";
  coingecko_id: string | null;
  name: string | null;
  symbol: string | null;
  official_twitter: string | null;
  official_websites: string[];
  sources: DataSource[];
}

export interface MetricReading extends Observation {
  note?: string;
}

export interface MarketSnapshot {
  token: ResolvedToken;
  requested_at: string;
  data_path: "coin_history" | "pool_ohlcv";
  pool_address: string | null;
  metrics: {
    price: MetricReading | null;
    market_cap: MetricReading | null;
    volume_24h: MetricReading | null;
    pool_liquidity: MetricReading | null;
  };
  /** Why a metric is null, keyed by metric name. */
  unavailable: Partial<Record<keyof MarketSnapshot["metrics"], string>>;
  sources: DataSource[];
}

const src = (s: Sourced<unknown>): DataSource => ({ endpoint: s.endpoint, queried_at: s.queried_at });

interface CoinByContract {
  id: string;
  symbol?: string;
  name?: string;
  links?: { homepage?: string[]; twitter_screen_name?: string | null };
}

interface OnchainTokenInfo {
  data?: {
    attributes?: {
      name?: string;
      symbol?: string;
      coingecko_coin_id?: string | null;
      twitter_handle?: string | null;
      websites?: string[];
    };
  };
}

/**
 * Normalize a Twitter/X handle. CoinGecko onchain data sometimes stores a
 * full URL or a "handle/status/123" path instead of the bare handle.
 */
export function cleanTwitterHandle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?(twitter|x)\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0];
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
}

const cleanList = (xs: unknown): string[] =>
  Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];

/**
 * Find a Solana token by contract address: listed coin first, then onchain data.
 * A "coingecko:<id>" reference (native coins, see native.ts) reads the coin by id.
 */
export async function resolveToken(contractAddress: string): Promise<ResolvedToken> {
  const address = contractAddress.trim();
  const coinId = coinIdFromRef(address);
  if (coinId) {
    const coin = await cgGet<CoinByContract>(
      `/coins/${coinId}`,
      { localization: "false", tickers: "false", market_data: "false", community_data: "false", developer_data: "false" },
      { ttlSeconds: DAY },
    );
    return {
      contract_address: null,
      kind: "coin",
      coingecko_id: coin.data.id,
      name: coin.data.name ?? null,
      symbol: coin.data.symbol ?? null,
      official_twitter: cleanTwitterHandle(coin.data.links?.twitter_screen_name),
      official_websites: cleanList(coin.data.links?.homepage),
      sources: [src(coin)],
    };
  }
  try {
    const coin = await cgGet<CoinByContract>(`/coins/solana/contract/${address}`, {}, { ttlSeconds: DAY });
    return {
      contract_address: address,
      kind: "coin",
      coingecko_id: coin.data.id,
      name: coin.data.name ?? null,
      symbol: coin.data.symbol ?? null,
      official_twitter: cleanTwitterHandle(coin.data.links?.twitter_screen_name),
      official_websites: cleanList(coin.data.links?.homepage),
      sources: [src(coin)],
    };
  } catch (e) {
    if (!(e instanceof CoinGeckoError) || e.kind !== "not_found") throw e;
  }

  const info = await cgGet<OnchainTokenInfo>(
    `/onchain/networks/solana/tokens/${address}/info`,
    {},
    { ttlSeconds: DAY },
  );
  const a = info.data.data?.attributes ?? {};
  return {
    contract_address: address,
    kind: a.coingecko_coin_id ? "coin" : "onchain",
    coingecko_id: a.coingecko_coin_id ?? null,
    name: a.name ?? null,
    symbol: a.symbol ?? null,
    official_twitter: cleanTwitterHandle(a.twitter_handle),
    official_websites: cleanList(a.websites),
    sources: [src(info)],
  };
}

interface MarketChartRange {
  prices?: [number, number][];
  market_caps?: [number, number][];
  total_volumes?: [number, number][];
}

interface PoolsResponse {
  data?: { attributes?: { address?: string; name?: string; reserve_in_usd?: string | null } }[];
}

interface OhlcvResponse {
  data?: { attributes?: { ohlcv_list?: Candle[] } };
}

/** Main pool of a token: the one with the highest current liquidity in USD. */
async function mainPool(address: string) {
  const pools = await cgGet<PoolsResponse>(`/onchain/networks/solana/tokens/${address}/pools`, {}, { ttlSeconds: 300 });
  let best: { address: string; name: string | null; reserve: number } | null = null;
  for (const p of pools.data.data ?? []) {
    const attr = p.attributes ?? {};
    const reserve = Number(attr.reserve_in_usd);
    if (!attr.address || !Number.isFinite(reserve)) continue;
    if (!best || reserve > best.reserve) best = { address: attr.address, name: attr.name ?? null, reserve };
  }
  return { pool: best, source: src(pools) };
}

/**
 * Market data for a Solana token at a given time.
 * Listed coins use coin history (price, market cap, 24h volume).
 * Onchain-only tokens use the main pool's hourly candles (price, 24h volume).
 * Pool liquidity is only available as a current value, never historical.
 */
export async function getMarketAt(contractAddress: string, at: Date): Promise<MarketSnapshot> {
  const token = await resolveToken(contractAddress);
  const atSec = Math.floor(at.getTime() / 1000);
  const sources: DataSource[] = [...token.sources];
  const unavailable: MarketSnapshot["unavailable"] = {};
  const metrics: MarketSnapshot["metrics"] = {
    price: null,
    market_cap: null,
    volume_24h: null,
    pool_liquidity: null,
  };

  // Current pool liquidity (both paths). Failure here must not break the rest.
  let pool: Awaited<ReturnType<typeof mainPool>>["pool"] = null;
  if (!token.contract_address) {
    unavailable.pool_liquidity = "metric_unavailable"; // a native coin has no Solana pool of its own
  } else try {
    const main = await mainPool(token.contract_address);
    pool = main.pool;
    sources.push(main.source);
    if (pool) {
      metrics.pool_liquidity = {
        value: pool.reserve,
        observed_at: main.source.queried_at,
        gap_seconds: Math.max(0, Math.round(Date.parse(main.source.queried_at) / 1000) - atSec),
        note: "Current liquidity of the main pool. CoinGecko does not provide historical pool liquidity.",
      };
    } else {
      unavailable.pool_liquidity = "no_pool_found";
    }
  } catch (e) {
    if (!(e instanceof CoinGeckoError) || e.kind === "rate_limited") throw e;
    unavailable.pool_liquidity = `pools_unavailable: ${e.kind}`;
  }

  if (token.coingecko_id) {
    const chart = await cgGet<MarketChartRange>(
      `/coins/${token.coingecko_id}/market_chart/range`,
      { vs_currency: "usd", from: atSec - COIN_WINDOW_SEC, to: atSec + COIN_WINDOW_SEC },
      { ttlSeconds: DAY },
    );
    sources.push(src(chart));
    const atMs = atSec * 1000;
    metrics.price = nearestPoint(chart.data.prices ?? [], atMs);
    metrics.market_cap = nearestPoint(chart.data.market_caps ?? [], atMs);
    metrics.volume_24h = nearestPoint(chart.data.total_volumes ?? [], atMs);
    // Hourly low/high around the claim time. Failure here keeps the point value.
    if (metrics.price) {
      try {
        const ohlc = await cgGet<[number, number, number, number, number][]>(
          `/coins/${token.coingecko_id}/ohlc/range`,
          { vs_currency: "usd", from: atSec - COIN_WINDOW_SEC, to: atSec + COIN_WINDOW_SEC, interval: "hourly" },
          { ttlSeconds: DAY },
        );
        sources.push(src(ohlc));
        // CoinGecko OHLC timestamps mark the candle close (checked 12/12/2026 against market_chart).
        const rows = Array.isArray(ohlc.data) ? ohlc.data.map((r) => [r[0] / 1000, r[1], r[2], r[3], r[4]] as [number, number, number, number, number]) : [];
        const range = rangeAround(rows, atSec, PRICE_RANGE_LOOKBACK_SECONDS, HOUR, "end");
        if (range) metrics.price = { ...metrics.price, range };
      } catch (e) {
        if (e instanceof CoinGeckoError && e.kind === "rate_limited") throw e;
      }
    }
    for (const k of ["price", "market_cap", "volume_24h"] as const) {
      if (!metrics[k]) unavailable[k] = "no_data_for_period";
    }
    return {
      token,
      requested_at: at.toISOString(),
      data_path: "coin_history",
      pool_address: pool?.address ?? null,
      metrics,
      unavailable,
      sources,
    };
  }

  // Onchain-only token: hourly candles of the main pool.
  unavailable.market_cap = "metric_unavailable";
  if (!pool) {
    unavailable.price = "no_data_for_period";
    unavailable.volume_24h = "no_data_for_period";
    return { token, requested_at: at.toISOString(), data_path: "pool_ohlcv", pool_address: null, metrics, unavailable, sources };
  }
  const ohlcv = await cgGet<OhlcvResponse>(
    `/onchain/networks/solana/pools/${pool.address}/ohlcv/hour`,
    { aggregate: 1, before_timestamp: atSec, limit: 24, currency: "usd", token: token.contract_address ?? undefined },
    { ttlSeconds: DAY },
  );
  sources.push(src(ohlcv));
  const candles = ohlcv.data.data?.attributes?.ohlcv_list ?? [];
  const candle = candleContaining(candles, atSec, HOUR);
  if (candle) {
    metrics.price = {
      value: candle[4],
      observed_at: new Date(candle[0] * 1000).toISOString(),
      gap_seconds: atSec - candle[0],
      note: `Close of the hourly candle containing the requested time (low ${candle[3]}, high ${candle[2]}).`,
      range: rangeAround(candles, atSec, PRICE_RANGE_LOOKBACK_SECONDS, HOUR, "start") ?? undefined,
    };
  } else {
    unavailable.price = "no_data_for_period";
  }
  if (candles.length > 0) {
    metrics.volume_24h = {
      value: volumeInWindow(candles, atSec, DAY),
      observed_at: at.toISOString(),
      gap_seconds: 0,
      note: `Sum of hourly volumes of the main pool only (${candles.length} candles). Other pools are not included.`,
    };
  } else {
    unavailable.volume_24h = "no_data_for_period";
  }
  return { token, requested_at: at.toISOString(), data_path: "pool_ohlcv", pool_address: pool.address, metrics, unavailable, sources };
}

/** Hourly candle reduced to what price-level checks need. `start` in unix seconds. */
export interface HourCandle {
  start: number;
  low: number;
  high: number;
}

/**
 * Hourly low/high candles for (toSec - windowSec, toSec]. Listed coins use
 * /coins/{id}/ohlc/range (stamp = candle close); onchain-only tokens use the main
 * pool's hourly OHLCV (stamp = candle open, max 1,000 candles).
 */
export async function getHourlyCandles(
  contractAddress: string,
  toSec: number,
  windowSec: number,
): Promise<{ candles: HourCandle[]; sources: DataSource[] }> {
  const token = await resolveToken(contractAddress);
  const sources: DataSource[] = [...token.sources];
  const fromSec = toSec - windowSec;
  if (token.coingecko_id) {
    const ohlc = await cgGet<[number, number, number, number, number][]>(
      `/coins/${token.coingecko_id}/ohlc/range`,
      { vs_currency: "usd", from: fromSec, to: toSec, interval: "hourly" },
      { ttlSeconds: DAY },
    );
    sources.push(src(ohlc));
    const rows = Array.isArray(ohlc.data) ? ohlc.data : [];
    return {
      candles: rows
        .filter((r) => Array.isArray(r) && r.slice(0, 5).every((x) => typeof x === "number"))
        .map((r) => ({ start: r[0] / 1000 - HOUR, low: r[3], high: r[2] }))
        .filter((c) => c.start + HOUR > fromSec && c.start <= toSec),
      sources,
    };
  }
  if (!token.contract_address) return { candles: [], sources };
  const { pool, source } = await mainPool(token.contract_address);
  sources.push(source);
  if (!pool) return { candles: [], sources };
  const ohlcv = await cgGet<OhlcvResponse>(
    `/onchain/networks/solana/pools/${pool.address}/ohlcv/hour`,
    { aggregate: 1, before_timestamp: toSec, limit: Math.min(1000, Math.ceil(windowSec / HOUR)), currency: "usd", token: token.contract_address ?? undefined },
    { ttlSeconds: DAY },
  );
  sources.push(src(ohlcv));
  return {
    candles: (ohlcv.data.data?.attributes?.ohlcv_list ?? [])
      .map((c) => ({ start: c[0], low: c[3], high: c[2] }))
      .filter((c) => c.start + HOUR > fromSec && c.start <= toSec),
    sources,
  };
}
