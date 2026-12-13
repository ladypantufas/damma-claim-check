// GET /api/market-at?address=<solana contract>&time=<ISO 8601>
// Returns CoinGecko market data for the token at that time, with sources.

import type { NextRequest } from "next/server";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { getMarketAt } from "@/lib/coingecko/market";
import { rateLimit } from "@/lib/ratelimit";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const STATUS: Record<CoinGeckoError["kind"], number> = {
  not_found: 404,
  rate_limited: 429,
  auth: 502,
  network: 502,
  bad_response: 502,
};

export async function GET(request: NextRequest) {
  const limited = await rateLimit(request, "market");
  if (limited) return limited;
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  const time = request.nextUrl.searchParams.get("time")?.trim() ?? "";

  if (!SOLANA_ADDRESS.test(address)) {
    return Response.json({ error: "Invalid Solana contract address." }, { status: 400 });
  }
  const at = new Date(time);
  if (!time || Number.isNaN(at.getTime())) {
    return Response.json({ error: "Invalid time. Use ISO 8601, e.g. 2026-12-01T14:00:00Z." }, { status: 400 });
  }
  if (at.getTime() > Date.now()) {
    return Response.json({ error: "Time is in the future." }, { status: 400 });
  }

  try {
    const snapshot = await getMarketAt(address, at);
    return Response.json({ ...snapshot, attribution: "Data provided by CoinGecko" });
  } catch (e) {
    if (e instanceof CoinGeckoError) {
      return Response.json(
        { error: e.message, kind: e.kind, endpoint: e.endpoint },
        { status: STATUS[e.kind] },
      );
    }
    console.error("market-at:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
