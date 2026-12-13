// Low-level CoinGecko Pro API client: one fetch wrapper with cache,
// retry on rate limit, typed errors and source tracking for reports.

const BASE_URL = "https://pro-api.coingecko.com/api/v3";

export type CoinGeckoErrorKind =
  | "not_found"
  | "rate_limited"
  | "auth"
  | "network"
  | "bad_response";

export class CoinGeckoError extends Error {
  constructor(
    public kind: CoinGeckoErrorKind,
    public endpoint: string,
    public status: number | null,
    message: string,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

/** Every value used in a report carries where and when it was fetched. */
export interface Sourced<T> {
  data: T;
  endpoint: string;
  queried_at: string;
}

type Params = Record<string, string | number | boolean | undefined>;

interface CacheEntry {
  expires: number;
  value: Sourced<unknown>;
}

const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 500;

function buildEndpoint(path: string, params: Params = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

function headers(): HeadersInit {
  const h: Record<string, string> = { accept: "application/json" };
  // In some environments the key is injected by a network proxy instead.
  const key = process.env.COINGECKO_API_KEY;
  if (key) h["x-cg-pro-api-key"] = key;
  return h;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET a CoinGecko endpoint. `ttlSeconds` controls the in-memory cache:
 * historical data can be cached for long, "now" data only briefly.
 */
export async function cgGet<T>(
  path: string,
  params: Params = {},
  { ttlSeconds = 600 }: { ttlSeconds?: number } = {},
): Promise<Sourced<T>> {
  const endpoint = buildEndpoint(path, params);
  const cached = cache.get(endpoint);
  if (cached && cached.expires > Date.now()) return cached.value as Sourced<T>;

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(BASE_URL + endpoint, {
        headers: headers(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new CoinGeckoError(
        "network",
        endpoint,
        null,
        `Could not reach CoinGecko: ${(e as Error).message}`,
      );
    }

    if (res.status === 429 && attempt === 0) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000);
      continue;
    }
    if (res.status === 429) {
      throw new CoinGeckoError("rate_limited", endpoint, 429, "CoinGecko rate limit reached.");
    }
    if (res.status === 401 || res.status === 403) {
      throw new CoinGeckoError("auth", endpoint, res.status, "CoinGecko API key missing or not allowed for this endpoint.");
    }
    if (res.status === 404) {
      throw new CoinGeckoError("not_found", endpoint, 404, "Not found on CoinGecko.");
    }
    if (!res.ok) {
      throw new CoinGeckoError("bad_response", endpoint, res.status, `CoinGecko returned HTTP ${res.status}.`);
    }

    let data: T;
    try {
      data = (await res.json()) as T;
    } catch {
      throw new CoinGeckoError("bad_response", endpoint, res.status, "CoinGecko returned invalid JSON.");
    }

    const value: Sourced<T> = { data, endpoint, queried_at: new Date().toISOString() };
    if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(endpoint, { expires: Date.now() + ttlSeconds * 1000, value });
    return value;
  }
  // Unreachable: the loop either returns or throws.
  throw new CoinGeckoError("bad_response", endpoint, null, "Unexpected client state.");
}
