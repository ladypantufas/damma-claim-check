// Simple per-IP limit for the API routes that spend money or quota (13/12/2026).
// Fixed window counter in the analyses database (Neon on Vercel, SQLite locally): works across
// serverless instances, no new service. The IP is never stored: only a SHA-256 of it (LGPD).
//
// Buckets (limits are ESTIMATES for the demo; change here):
// - ai:       routes that call Groq/Gemini (extract, report, provenance). Also a global daily cap,
//             so many IPs together cannot empty the US$ 8/month Groq budget.
// - market:   routes that call CoinGecko, SEC, brapi, BCB or open outside pages (check, market-at, post, article).
// - register: Solana registration, which spends SOL from the issuer key.
// RATE_LIMIT=off turns it off (local tests, debugging).

import { createHash } from "node:crypto";
import { getDb } from "../db";

export type Bucket = "ai" | "market" | "register";

interface Rule {
  perIp: number;
  windowSeconds: number;
  /** All IPs together, per UTC day. */
  globalPerDay?: number;
}

export const RULES: Record<Bucket, Rule> = {
  ai: { perIp: 30, windowSeconds: 3600, globalPerDay: 400 },
  market: { perIp: 60, windowSeconds: 3600 },
  register: { perIp: 5, windowSeconds: 3600, globalPerDay: 50 },
};

const DAY = 86400;
const SCHEMA = `CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_end INTEGER NOT NULL
)`;
let ready: Promise<void> | null = null;

/** First address of x-forwarded-for (set by Vercel), then x-real-ip. */
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || request.headers.get("x-real-ip")?.trim() || "unknown";
}

const hashIp = (ip: string) => createHash("sha256").update("damma-rl:" + ip).digest("hex").slice(0, 32);

async function bump(key: string, windowEnd: number): Promise<number> {
  const db = await getDb();
  ready ??= db.run(SCHEMA);
  await ready;
  const rows = await db.all<{ count: number }>(
    "INSERT INTO rate_limits (key, count, window_end) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = rate_limits.count + 1 RETURNING count",
    [key, windowEnd],
  );
  return Number(rows[0]?.count ?? 1);
}

function tooMany(retryAfter: number, message: string): Response {
  return Response.json(
    { error: message, kind: "rate_limited", retry_after_seconds: retryAfter },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

const minutes = (s: number) => Math.max(1, Math.ceil(s / 60));

/**
 * Counts this request. Returns a 429 Response when over the limit, or null to go on.
 * If the database fails, the request goes on (the demo must not fall because of the counter).
 * The headers are read before the try: during the build Next.js throws from request.headers to mark
 * the route as dynamic, and that signal must reach Next.js, not the catch below.
 */
export async function rateLimit(request: Request, bucket: Bucket, now = Date.now()): Promise<Response | null> {
  if (process.env.RATE_LIMIT?.trim().toLowerCase() === "off") return null;
  const rule = RULES[bucket];
  const t = Math.floor(now / 1000);
  const ip = hashIp(clientIp(request));
  try {
    const start = t - (t % rule.windowSeconds);
    const end = start + rule.windowSeconds;
    const n = await bump(`${bucket}:ip:${ip}:${start}`, end);
    if (n > rule.perIp) {
      return tooMany(end - t, `Too many requests from your network: at most ${rule.perIp} per ${minutes(rule.windowSeconds)} minutes here. Try again in ${minutes(end - t)} minutes.`);
    }
    if (rule.globalPerDay) {
      const dayEnd = t - (t % DAY) + DAY;
      const g = await bump(`${bucket}:all:${dayEnd - DAY}`, dayEnd);
      if (g > rule.globalPerDay) {
        return tooMany(dayEnd - t, `The demo reached today's limit for this action (${rule.globalPerDay} for everyone). It resets at 00:00 UTC.`);
      }
    }
    if (Math.random() < 0.02) await (await getDb()).run("DELETE FROM rate_limits WHERE window_end < ?", [t]);
    return null;
  } catch (e) {
    console.error("rate limit:", e);
    return null;
  }
}
