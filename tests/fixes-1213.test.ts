// SYNTHETIC cases (invented text and numbers) for the fixes from the CoinDesk test
// (real article read on 13/12/2026, text kept outside the repo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { nativeCoinId } from "../src/lib/coingecko/native";
import { validateClaims, sentenceAround, namedWeekday, type Claim } from "../src/lib/claims/schema";
import { checkClaim, priceRole } from "../src/lib/check/engine";
import type { MarketSnapshot } from "../src/lib/coingecko/market";

const TEXT = [
  "O bitcoin subiu 2,0% nas últimas 24 horas, para US$ 50.000.",
  "Os ETFs de bitcoin registraram saídas líquidas de US$ 100 milhões na sexta-feira.",
  "No mês, as saídas já somam US$ 900 milhões.",
  "Entre as 15h e as 18h, o volume de negociações iniciadas por compradores no mercado de futuros perpétuos superou em US$ 70 milhões o das iniciadas por vendedores.",
  "No mercado à vista da corretora, as vendas superaram as compras em US$ 30 milhões no mesmo período.",
  "Com isso, o bitcoin está acima dos US$ 49.000 necessários para fechar a semana em alta.",
  "Um fechamento no domingo abaixo de US$ 49.000 marcaria a décima semana de queda.",
  "A alta vem depois de o bitcoin superar por um breve período os US$ 55 mil na quarta-feira.",
  "O bitcoin perdeu cerca de 40% ao longo dessas semanas, com a maior queda na semana passada, quando recuou 20%.",
].join(" ");

const raw = (quote: string, metric: string, value: number, unit = "USD", period: string | null = null) => ({
  id: "x", quote, token_mention: "bitcoin", contract_address: null, metric, claimed_value: value, qualifier: "exact", unit, period, claim_time: null,
});

test("native coins are found by a fixed list, never by a loose symbol match", () => {
  assert.equal(nativeCoinId("BTC"), "bitcoin");
  assert.equal(nativeCoinId("Bitcoin (BTC)"), "bitcoin");
  assert.equal(nativeCoinId("o bitcoin"), "bitcoin");
  assert.equal(nativeCoinId("$SOL"), "solana");
  assert.equal(nativeCoinId("Ether"), "ethereum");
  assert.equal(nativeCoinId("wrapped bitcoin"), null);
  assert.equal(nativeCoinId("Bitcoin Cash"), null);
  assert.equal(nativeCoinId("JUP"), null);
  assert.equal(nativeCoinId(null), null);
});

test("ETF flows, perpetuals and buyers-vs-sellers balances are not 24h volume", () => {
  const r = validateClaims({
    claims: [
      raw("saídas líquidas de US$ 100 milhões", "volume_24h", 100e6),
      raw("as saídas já somam US$ 900 milhões", "volume_24h", 900e6),
      raw("superou em US$ 70 milhões", "volume_24h", 70e6),
      raw("as vendas superaram as compras em US$ 30 milhões", "volume_24h", 30e6),
    ],
    not_checkable: [],
    context_flags: [],
  }, TEXT);
  assert.equal(r.claims.length, 0);
  assert.deepEqual(r.not_checkable?.map((n) => n.reason), ["fund_flows", "fund_flows", "derivatives_market", "order_flow"]);
});

test("a price that is a condition or a threshold is not a price that happened", () => {
  assert.equal(priceRole("US$ 49.000 necessários para fechar a semana em alta", 49000), "level_analysis");
  assert.equal(priceRole("Um fechamento no domingo abaixo de US$ 49.000", 49000), "level_analysis");
  assert.equal(priceRole("superar por um breve período os US$ 55 mil", 55000), "event");
  assert.equal(priceRole("para US$ 50.000", 50000), null);
});

test("sentence and weekday are read from the source text", () => {
  assert.equal(sentenceAround(TEXT, "os US$ 55 mil"), "A alta vem depois de o bitcoin superar por um breve período os US$ 55 mil na quarta-feira.");
  assert.equal(namedWeekday("na quarta-feira"), 3);
  assert.equal(namedWeekday("pela segunda vez consecutiva"), null);
  assert.equal(namedWeekday("Na segunda (7), o papel subiu"), 1);
  assert.equal(namedWeekday("entre segunda-feira e sexta-feira"), null); // two days: no single day
});

test("a fall keeps its sign; a calendar period is marked", () => {
  const r = validateClaims({
    claims: [
      raw("perdeu cerca de 40% ao longo dessas semanas", "price_change_pct", 40, "percent", "9w"),
      raw("quando recuou 20%", "price_change_pct", 20, "percent", "1w"),
      raw("subiu 2,0% nas últimas 24 horas", "price_change_pct", 2, "percent", "24h"),
    ],
    not_checkable: [],
    context_flags: [],
  }, TEXT);
  assert.deepEqual(r.claims.map((c) => c.claimed_value), [-40, -20, 2]);
  assert.deepEqual(r.claims.map((c) => c.calendar_period ?? false), [true, true, false]);
});

const PUB = "2026-12-12T13:38:00Z"; // a Saturday
const NOW = new Date("2026-12-13T02:00:00Z");
const btc = (over: Partial<Claim>): Claim => ({
  id: "c1", quote: "q", token_mention: "bitcoin", contract_address: null, metric: "price",
  claimed_value: 50000, unit: "USD", period: null, claim_time: null, ...over,
});
function fakeMarket(price: number) {
  const refs: string[] = [];
  const fn = async (ref: string, at: Date): Promise<MarketSnapshot> => {
    refs.push(ref);
    return {
      token: { contract_address: null, kind: "coin", coingecko_id: "bitcoin", name: "Bitcoin", symbol: "btc", official_twitter: null, official_websites: [], sources: [] },
      requested_at: at.toISOString(), data_path: "coin_history", pool_address: null,
      metrics: { price: { value: price, observed_at: at.toISOString(), gap_seconds: 60 }, market_cap: null, volume_24h: null, pool_liquidity: null },
      unavailable: {}, sources: [],
    };
  };
  return { fn, refs };
}

test("bitcoin without contract address is checked by its CoinGecko id", async () => {
  const m = fakeMarket(50200);
  const r = await checkClaim(btc({}), PUB, { market: m.fn, now: NOW });
  assert.equal(r.verdict, "confirmed");
  assert.ok(m.refs.every((x) => x === "coingecko:bitcoin"));
  assert.equal(r.token?.coingecko_id, "bitcoin");
});

test("a token that is not on the list still needs its address", async () => {
  const m = fakeMarket(1);
  const r = await checkClaim(btc({ token_mention: "JUP" }), PUB, { market: m.fn, now: NOW });
  assert.equal(r.inconclusive_reason, "ambiguous_token");
  assert.equal(m.refs.length, 0);
});

test("a number placed on a day outside the 24h window is not compared", async () => {
  const m = fakeMarket(47000);
  const r = await checkClaim(btc({ claimed_value: 55000, named_day: 3 }), PUB, { market: m.fn, now: NOW });
  assert.equal(r.inconclusive_reason, "named_day_outside_window");
  assert.equal(m.refs.length, 0);
});

test("a number placed on the day before is checked against the 24h range", async () => {
  const m = fakeMarket(47000);
  const candles = async () => ({ candles: [{ start: 1, low: 46000, high: 48000 }], sources: [] });
  const r = await checkClaim(btc({ claimed_value: 46700, named_day: 5 }), PUB, { market: m.fn, candles, now: NOW });
  assert.equal(r.verdict, "confirmed");
});

test("a calendar period is inconclusive, not compared with a rolling period", async () => {
  const m = fakeMarket(47000);
  const r = await checkClaim(btc({ metric: "price_change_pct", unit: "percent", claimed_value: -20, period: "1w", calendar_period: true }), PUB, { market: m.fn, now: NOW });
  assert.equal(r.inconclusive_reason, "calendar_period");
});

test("a quote that ends its sentence does not pull in the next sentence", () => {
  const t = "O preço estava na casa dos US$ 50.000. Um fechamento no domingo abaixo de US$ 49.000 marcaria queda.";
  assert.equal(sentenceAround(t, "o preço estava na casa dos US$ 50.000."), "O preço estava na casa dos US$ 50.000.");
});

test("a low or high reached in the period is a past move", () => {
  assert.equal(priceRole("depois de atingir uma mínima de US$ 45.000 mais cedo no período", 45000), "event");
});

test("a level far from every price in the window gets no touch context", async () => {
  const { levelContext } = await import("../src/lib/check/engine");
  const candles = async () => ({ candles: [{ start: 1, low: 46000, high: 48000 }], sources: [] });
  const item = { quote: "US$ 1.200 acima", reason: "price_level_analysis" as const, level: { value: 1200, token_mention: "bitcoin", contract_address: null } };
  assert.equal(await levelContext(item, null, PUB, { candles }), null);
  const ok = await levelContext({ ...item, level: { ...item.level, value: 47000 } }, null, PUB, { candles });
  assert.equal(ok?.touch_hours, 1);
});

test("numbers with thousand separators find their own clause", async () => {
  const { clauseAround } = await import("../src/lib/check/rules");
  const q = "A maior criptomoeda subiu 2,3% nas últimas 24 horas, para US$ 47.700, depois de atingir uma mínima de US$ 45.000 mais cedo no período.";
  assert.equal(clauseAround(q, 47700).trim(), "para US$ 47.700");
  assert.equal(priceRole(q, 47700), null);
  assert.equal(priceRole(q, 45000), "event");
});
