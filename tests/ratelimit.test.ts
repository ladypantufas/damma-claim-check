// Per-IP limit on paid routes, with SQLite in memory (no network).
process.env.SQLITE_PATH = ":memory:";
process.env.DATABASE_URL = "";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp, rateLimit, RULES } from "../src/lib/ratelimit";
import { getDb } from "../src/lib/db";

const req = (ip: string) => new Request("http://x/api/extract", { method: "POST", headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });
const T = Date.UTC(2026, 11, 15, 12, 0, 0);

test("client IP is the first x-forwarded-for address, then x-real-ip", () => {
  assert.equal(clientIp(req("1.2.3.4")), "1.2.3.4");
  assert.equal(clientIp(new Request("http://x", { headers: { "x-real-ip": "5.6.7.8" } })), "5.6.7.8");
  assert.equal(clientIp(new Request("http://x")), "unknown");
});

test("one IP gets 429 with Retry-After after its limit; another IP still passes; next window resets", async () => {
  const { perIp } = RULES.market;
  for (let i = 0; i < perIp; i++) assert.equal(await rateLimit(req("9.9.9.9"), "market", T), null);
  const blocked = await rateLimit(req("9.9.9.9"), "market", T);
  assert.equal(blocked?.status, 429);
  assert.equal(blocked?.headers.get("Retry-After"), "3600");
  const body = (await blocked!.json()) as { kind: string; error: string };
  assert.equal(body.kind, "rate_limited");
  assert.match(body.error, /Too many requests/);
  assert.equal(await rateLimit(req("8.8.8.8"), "market", T), null);
  assert.equal(await rateLimit(req("9.9.9.9"), "market", T + 3600_000), null);
});

test("the raw IP is never stored", async () => {
  const rows = await (await getDb()).all<{ key: string }>("SELECT key FROM rate_limits");
  assert.ok(rows.length > 0);
  assert.ok(rows.every((r) => !r.key.includes("9.9.9.9")));
});

test("global daily cap blocks everyone once reached", async () => {
  const cap = RULES.register.globalPerDay!;
  for (let i = 0; i < cap; i++) assert.equal(await rateLimit(req(`7.0.${Math.floor(i / 200)}.${i % 200}`), "register", T), null);
  const r = await rateLimit(req("6.6.6.6"), "register", T);
  assert.equal(r?.status, 429);
  assert.match(((await r!.json()) as { error: string }).error, /today's limit/);
});

test("RATE_LIMIT=off turns it off", async () => {
  process.env.RATE_LIMIT = "off";
  for (let i = 0; i < RULES.register.perIp + 2; i++) assert.equal(await rateLimit(req("1.1.1.1"), "register", T), null);
  delete process.env.RATE_LIMIT;
});

test("an error from request.headers is not swallowed (Next.js uses it to mark the route as dynamic)", async () => {
  const signal = new Error("bail out of prerendering");
  const r = new Request("http://x/api/market-at");
  Object.defineProperty(r, "headers", { get: () => { throw signal; } });
  await assert.rejects(rateLimit(r, "market", T), (e) => e === signal);
});
