// "Check a post": steps for a short post of any asset (13/12/2026, inspired by insider-trade
// feeds such as the Appaloosa 13F post). Rules and public data only:
// - US stock trades and "since" moves: SEC 13F (EDGAR) and daily closes (brapi.dev).
// - Crypto tokens: CoinGecko search, then the official links CoinGecko lists.
// - Promotional words: a fixed list, never rated.
// The article flow (/check) is not touched.

import { createHash, randomUUID } from "node:crypto";
import { canonicalJson } from "../report/canonical";
import { dailyCloses, type DailyClose } from "../market-br/sources";
import { companyForTicker, filingAndPrevious, findAccession, holdingsOf, type Filing13F, type Holding } from "../sec/edgar";
import { searchToken, type TokenSearch } from "../coingecko/search";
import { resolveToken, getMarketAt, type DataSource } from "../coingecko/market";
import { cryptoMentions, linksIn, promoPhrases, sinceClaims, tradeClaims, type PromoPhrase } from "./parse";
import { marketNumbers, priceTargets, type PriceTarget } from "./signals";
import { checkClaim, type CheckedClaim } from "../check/engine";
import { checkConflictOfInterest, type ConflictResult } from "../provenance/disclosures";
import { cleanTwitterHandle } from "../coingecko/market";
import { checkBonds } from "./br-bonds";

export const POST_CHECK_VERSION = "damma-postcheck-v3";
/** Risk signals for a token (ESTIMATES, chosen for the demo 13/12/2026): never a verdict. */
export const NEW_POOL_DAYS = 30;
export const LOW_LIQUIDITY_USD = 100_000;
/** A trade value within 2% of the 13F estimate counts as consistent (rounding of prices). */
export const TRADE_TOLERANCE = 0.02;
/** A "since" move within 0.5 percentage point counts as consistent. */
export const SINCE_TOLERANCE_PP = 0.5;

export type Verdict = "consistent" | "inaccurate" | "imprecise" | "misleading" | "not_checked";

export interface CheckedItem {
  quote: string;
  verdict: Verdict;
  /** Plain-language reason, with the numbers used. */
  detail: string;
  data: Record<string, unknown>;
}

export interface PostReport {
  report_id: string;
  version: string;
  author_handle: string | null;
  created_at: string;
  text: string;
  filing: { accession: string; filer: string; form: string; period: string; filing_date: string; previous_period: string | null; days_after_quarter_end: number; url: string } | null;
  stock_claims: CheckedItem[];
  /** Brazilian Treasury bonds (Tesouro Direto rates, break-even inflation, target, history, Focus), 14/12/2026. */
  br_bonds: CheckedItem[];
  tokens: (TokenSearch & { official: { websites: string[]; twitter: string | null } | null; price_now_usd: number | null; price_at: string | null })[];
  links: { url: string; official_match: boolean | null }[];
  promotional: PromoPhrase[];
  /** Numbers about a token in the post, checked against CoinGecko at the time of the check. */
  market_claims: CheckedClaim[];
  /** Price targets: predictions, never rated. Recorded with the price at the check, to compare at the deadline. */
  targets: (PriceTarget & { price_at_check_usd: number | null; checked_at: string })[];
  risk_signals: { ticker: string; signal: "new_pool" | "low_liquidity" | "unlisted"; detail: string }[];
  conflict_of_interest: ConflictResult & { interested_source: string | null };
  notes: string[];
  data_sources: DataSource[];
  sha256: string;
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const usd = (n: number) => `$${(n / 1e6).toLocaleString("en", { maximumFractionDigits: 2 })}M`;
const pp = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

interface Deps {
  filings?: typeof filingAndPrevious;
  company?: typeof companyForTicker;
  closes?: (ticker: string, from: string, to: string) => Promise<DailyClose[]>;
  search?: typeof searchToken;
  resolve?: typeof resolveToken;
  market?: typeof getMarketAt;
  check?: typeof checkClaim;
  bonds?: typeof checkBonds;
  now?: () => Date;
  id?: () => string;
}

/** Trade claim against two 13F filings. The 13F has no trade prices: the value is the change in shares at the quarter-end price, an ESTIMATE. */
export function checkTrade(
  claim: { quote: string; side: "sold" | "bought"; claimed_value: number },
  now: Holding[],
  before: Holding[],
  periods: { current: string; previous: string },
): CheckedItem {
  const shares = (hs: Holding[]) => hs.filter((h) => !h.put_call);
  const opts = [...now, ...before].filter((h) => h.put_call);
  const sNow = shares(now).reduce((a, h) => a + h.shares, 0);
  const sBefore = shares(before).reduce((a, h) => a + h.shares, 0);
  const vNow = shares(now).reduce((a, h) => a + h.value, 0);
  const vBefore = shares(before).reduce((a, h) => a + h.value, 0);
  const data = { shares_previous: sBefore, shares_current: sNow, value_previous: vBefore, value_current: vNow, options: opts.map((o) => ({ issuer: o.issuer, put_call: o.put_call, value: o.value, shares: o.shares })) };

  // Only options moved: the post calls an option position a stock trade.
  if (sNow === sBefore && opts.length) {
    const o = opts[0];
    const inNow = now.some((h) => h.put_call);
    return {
      quote: claim.quote,
      verdict: "misleading",
      detail: `The 13F shows no change in shares. The ${usd(o.value)} position is a ${o.put_call!.toUpperCase()} option on ${o.issuer} (${o.shares.toLocaleString("en")} shares underlying), ${inNow ? "opened" : "closed"} in the quarter. A put is a bet that the price falls: closing it is not selling the stock.`,
      data,
    };
  }
  if (sNow === sBefore) return { quote: claim.quote, verdict: "inaccurate", detail: `The 13F shows the same number of shares in both quarters (${sNow.toLocaleString("en")}).`, data };
  const side = sNow < sBefore ? "sold" : "bought";
  const delta = Math.abs(sNow - sBefore);
  // Price per share at the quarter end of the side that still has shares.
  const price = sNow > 0 ? vNow / sNow : vBefore / sBefore;
  const priceAt = sNow > 0 ? periods.current : periods.previous;
  const estimate = delta * price;
  const diff = Math.abs(claim.claimed_value - estimate) / estimate;
  const dataOut = { ...data, shares_change: sNow - sBefore, price_per_share: price, price_date: priceAt, estimate };
  if (side !== claim.side) {
    return { quote: claim.quote, verdict: "inaccurate", detail: `The 13F shows the fund ${side} ${delta.toLocaleString("en")} shares, not ${claim.side}.`, data: dataOut };
  }
  const how = `${delta.toLocaleString("en")} shares ${side} between ${periods.previous} and ${periods.current}, × $${price.toFixed(2)} (13F value per share on ${priceAt}) = ${usd(estimate)} (estimate: the 13F has no trade prices).`;
  return diff <= TRADE_TOLERANCE
    ? { quote: claim.quote, verdict: "consistent", detail: `Matches the 13F: ${how}`, data: dataOut }
    : { quote: claim.quote, verdict: "inaccurate", detail: `Differs from the 13F by ${(diff * 100).toFixed(1)}%: ${how}`, data: dataOut };
}

export async function checkPost(text: string, deps: Deps = {}, authorHandle: string | null = null): Promise<PostReport> {
  const { filings = filingAndPrevious, company = companyForTicker, closes = dailyCloses, search = searchToken, resolve = resolveToken, market = getMarketAt, check = checkClaim, bonds = checkBonds, now = () => new Date(), id = randomUUID } = deps;
  const author = cleanTwitterHandle(authorHandle);
  const createdAt = now().toISOString();
  const notes: string[] = [];
  const sources: DataSource[] = [];
  const trades = tradeClaims(text);
  const sinces = sinceClaims(text);
  const stockTickers = new Set([...trades, ...sinces].map((c) => c.ticker));
  const stock_claims: CheckedItem[] = [];

  // 1. SEC 13F, when the post cites it.
  let filing: PostReport["filing"] = null;
  let f: { current: Filing13F; previous: Filing13F | null } | null = null;
  const accession = findAccession(text);
  if (accession) {
    try {
      f = await filings(accession);
      const c = f.current;
      filing = { accession, filer: c.filer, form: c.form, period: c.period, filing_date: c.filing_date, previous_period: f.previous?.period ?? null, days_after_quarter_end: days(c.period, c.filing_date), url: c.url };
      sources.push({ endpoint: c.url, queried_at: createdAt });
      if (f.previous) sources.push({ endpoint: f.previous.url, queried_at: createdAt });
      notes.push(`A 13F shows positions on the last day of the quarter (${c.period}). It does not say on which day of the quarter a stock was bought or sold, nor at what price. It was filed on ${c.filing_date}, ${filing.days_after_quarter_end} days after the quarter end.`);
    } catch (e) {
      notes.push(`SEC filing ${accession} not checked: ${(e as Error).message}`);
    }
  } else if (trades.length) {
    notes.push("The content cites no SEC filing number: the trades are not checked.");
  }

  for (const t of trades) {
    if (!f?.previous) {
      stock_claims.push({ quote: t.quote, verdict: "not_checked", detail: f ? "No previous 13F to compare with." : "No SEC filing to compare with.", data: {} });
      continue;
    }
    const name = await company(t.ticker).catch(() => null);
    if (!name) {
      stock_claims.push({ quote: t.quote, verdict: "not_checked", detail: `Ticker ${t.ticker} not found in the SEC company list.`, data: {} });
      continue;
    }
    stock_claims.push(checkTrade(t, holdingsOf(f.current.holdings, name), holdingsOf(f.previous.holdings, name), { current: f.current.period, previous: f.previous.period }));
  }

  // 2. "Up X% since the trade date": the trade date is not public in a 13F.
  for (const s of sinces) {
    const from = filing?.period ?? null;
    const today = createdAt.slice(0, 10);
    let rows: DailyClose[] = [];
    try {
      if (from) rows = await closes(s.ticker, from, today);
      if (from) sources.push({ endpoint: `brapi.dev/api/quote/${s.ticker}?interval=1d&startDate=${from}&endDate=${today}`, queried_at: createdAt });
    } catch (e) {
      notes.push(`Prices for ${s.ticker} not read: ${(e as Error).message}`);
    }
    const first = rows.find((r) => r.date >= (from ?? ""));
    const last = rows.at(-1);
    const real = first && last ? ((last.close - first.close) / first.close) * 100 : null;
    const tradeDate = /trade|operação|compra|venda|bought|sold/i.test(s.since);
    const measured = real === null ? "" : ` Measured from the quarter end: ${first!.date} close $${first!.close.toFixed(2)} → ${last!.date} close $${last!.close.toFixed(2)} = ${pp(real)} (brapi.dev daily closes).`;
    if (tradeDate && filing) {
      const near = real !== null && Math.abs(real - s.claimed_pct) <= SINCE_TOLERANCE_PP;
      stock_claims.push({
        quote: s.quote,
        verdict: "imprecise",
        detail: `The trade date is not public: the 13F only shows the position on ${filing.period}, so "${s.since}" really means "since the quarter end".${measured}${near ? " The number matches the quarter end, not a trade date." : ""}`,
        data: { claimed_pct: s.claimed_pct, measured_pct: real, from: first?.date ?? null, to: last?.date ?? null },
      });
    } else {
      stock_claims.push({ quote: s.quote, verdict: "not_checked", detail: `The starting date ("${s.since}") cannot be read from the content.`, data: { claimed_pct: s.claimed_pct } });
    }
  }

  // "Public N days after the trade": a 13F is counted from the quarter end, not from a trade.
  const lag = text.match(/[^.;!?\n]*\b(\d{1,3})\s+days?\s+after\s+the\s+trade\b[^.;!?\n]*/i);
  if (lag && filing) {
    const n = Number(lag[1]);
    const start = filing.previous_period ?? null;
    stock_claims.push({
      quote: lag[0].trim(),
      verdict: n === filing.days_after_quarter_end ? "imprecise" : "inaccurate",
      detail: `The filing came ${filing.days_after_quarter_end} days after the quarter end (${filing.period} → ${filing.filing_date}), not after the trade. A trade in the quarter${start ? ` (${start} to ${filing.period})` : ""} became public between ${filing.days_after_quarter_end} and about ${filing.days_after_quarter_end + (start ? days(start, filing.period) : 92)} days later.`,
      data: { claimed_days: n, days_after_quarter_end: filing.days_after_quarter_end },
    });
  }

  // 3. Crypto tokens named with a cashtag (stock tickers already handled are skipped).
  const tokens: PostReport["tokens"] = [];
  for (const m of cryptoMentions(text).filter((m) => !stockTickers.has(m.ticker))) {
    try {
      const r = await search(m.ticker, m.name);
      sources.push(...r.data_sources);
      let official: { websites: string[]; twitter: string | null } | null = null;
      let price: number | null = null;
      if (r.token) {
        const t = await resolve(r.token.ref);
        sources.push(...t.sources);
        official = { websites: t.official_websites, twitter: t.official_twitter };
        const snap = await market(r.token.ref, now()).catch(() => null);
        price = snap?.metrics.price?.value ?? null;
        if (snap) sources.push(...snap.sources);
      }
      tokens.push({ ...r, official, price_now_usd: price, price_at: price === null ? null : createdAt });
    } catch (e) {
      notes.push(`Token ${m.ticker} not checked: ${(e as Error).message}`);
    }
  }

  // 4. Links: compared with the official links CoinGecko lists, only when there are some.
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  };
  const officialHosts = tokens.flatMap((t) => [...(t.official?.websites ?? []).map(host), ...(t.official?.twitter ? ["x.com/" + t.official.twitter.toLowerCase()] : [])]);
  const links = linksIn(text).map((url) => {
    if (!officialHosts.length) return { url, official_match: null };
    const h = host(url);
    const path = url.replace(/^https?:\/\/(www\.)?(twitter|x)\.com\//i, "x.com/").toLowerCase();
    return { url, official_match: officialHosts.some((o) => o === h || path.startsWith(o)) };
  });
  if (tokens.some((t) => t.token) && /\b(website|site|x account|twitter|telegram)\b/i.test(text) && !linksIn(text).length) {
    notes.push("The content says the project has an official website, X account or Telegram but gives no link, so there is nothing to compare. The official links CoinGecko lists are shown with the token.");
  }

  // 5. Market numbers about an identified token (price, market cap, volume, liquidity), at the time of the check.
  const known = tokens.filter((t) => t.token);
  const market_claims: CheckedClaim[] = [];
  for (const [i, n] of marketNumbers(text, known.map((t) => t.ticker)).entries()) {
    const t = known.find((k) => k.ticker === n.ticker)!;
    const claim = {
      id: `m${i + 1}`, quote: n.quote, token_mention: `$${n.ticker}`, contract_address: t.token!.ref, metric: n.metric,
      claimed_value: n.claimed_value, qualifier: n.qualifier, unit: "USD" as const, period: n.metric === "volume_24h" ? "24h" : null, claim_time: null,
    };
    try {
      const r = await check(claim, createdAt);
      market_claims.push(r);
      sources.push(...r.data_sources);
    } catch (e) {
      notes.push(`"${n.quote}" not checked: ${(e as Error).message}`);
    }
  }
  if (market_claims.length) notes.push("The content has no publication time: its market numbers are compared with CoinGecko at the time of the check.");

  // 6. Price targets: recorded with today's price, never rated (compared at the deadline in a later version).
  const targets = priceTargets(text, tokens.map((t) => t.ticker), now()).map((p) => ({
    ...p,
    price_at_check_usd: tokens.find((t) => t.ticker === p.ticker)?.price_now_usd ?? null,
    checked_at: createdAt,
  }));

  // 7. Risk signals for unlisted tokens: pool age and liquidity (CoinGecko onchain). Signals, not verdicts.
  const risk_signals: PostReport["risk_signals"] = [];
  for (const t of known) {
    const c = t.token!;
    if (c.kind !== "onchain") continue;
    risk_signals.push({ ticker: t.ticker, signal: "unlisted", detail: "Not listed as a coin on CoinGecko: only tracked through DEX pools." });
    if (c.pool_created_at) {
      const age = days(c.pool_created_at, createdAt);
      if (age < NEW_POOL_DAYS) risk_signals.push({ ticker: t.ticker, signal: "new_pool", detail: `Its main pool was created ${age} day(s) ago (${c.pool_created_at.slice(0, 10)}).` });
    }
    if (c.liquidity_usd !== null && c.liquidity_usd < LOW_LIQUIDITY_USD) {
      risk_signals.push({ ticker: t.ticker, signal: "low_liquidity", detail: `Pool liquidity $${Math.round(c.liquidity_usd).toLocaleString("en")}: a large sale can move the price a lot.` });
    }
  }

  // 8. Conflict of interest: the article phrase list, plus "the author is the project's own account".
  const coi = checkConflictOfInterest(text, tokens.length > 0 || trades.length > 0);
  const own = author ? known.find((t) => t.official?.twitter?.toLowerCase() === author.toLowerCase()) : undefined;
  const conflict_of_interest = { ...coi, interested_source: own ? `@${author} is the official X account of ${own.ticker} on CoinGecko: the project talking about itself.` : null };

  // 7. Brazilian Treasury bonds: rates, break-even and comparisons (rules and official data only).
  const bondCheck = await bonds(text, { now });
  const br_bonds = bondCheck.items;
  notes.push(...bondCheck.notes);
  sources.push(...bondCheck.sources);

  const promotional = promoPhrases(text);
  const body = {
    report_id: id(), version: POST_CHECK_VERSION, author_handle: author, created_at: createdAt, text, filing, stock_claims, br_bonds, tokens, links, promotional,
    market_claims, targets, risk_signals, conflict_of_interest, notes, data_sources: sources,
  };
  return { ...body, sha256: createHash("sha256").update(canonicalJson(body)).digest("hex") };
}
