# DAMMA Claim Check

A verified news layer for Solana tokens. DAMMA Claim Check extracts the numeric market claims in a post or article (price, % change, market cap, volume, liquidity), checks each one against CoinGecko data at the time of publication, and issues a public report whose SHA-256 hash is anchored on Solana.

Two ways in:

- **Check a text** (`/check`): an article or long post, pasted or read from its link. The report follows the DAMMA method in 8 steps: claims, alterations and context, sources and authors, thematic blocks, cross-check with market data, report, registration, delivery.
- **Check a post** (`/api/post`): a short post about any asset, such as an insider-trade post citing an SEC 13F filing or a post naming crypto tokens. Fixed rules and public data only, no language model.

Built for the **Long Tail: CoinGecko API Hackathon on Solana** (Superteam Earn), track **Analytics, Data & Media**. Built during the hackathon, starting 1 December 2026.

> Not investment advice. This report verifies factual claims against market data only.

## Setup

### Database (Neon Postgres)

Reports, their claims and verdicts are stored in a database (public records only).

- Without `DATABASE_URL`, a local SQLite file is used (`.data/damma.sqlite`). Good for local work and tests.
- With `DATABASE_URL`, reports go to Postgres on [Neon](https://neon.com) (free plan). Needed on Vercel, whose disk is not kept.

Steps:

1. In the Neon console, open the project, click **Connect** and copy the connection string (`postgresql://...`).
2. Save it as `DATABASE_URL`: in `.env.local` for local runs, or in the host's secret settings (Vercel: Settings, Environment Variables). It contains the database password: never commit it.
3. Run `npm run db:check`. It creates the tables if missing, writes and reads a test row, and prints only the driver and server name.

Behind an HTTPS proxy, run with `NODE_USE_ENV_PROXY=1` so the Neon driver's requests use it.

## How CoinGecko API is used

CoinGecko is the reference for every crypto market number in a report. All calls go through one server-side client (`src/lib/coingecko/client.ts`, Pro API with the hackathon Analyst key), with an in-memory cache, a retry on rate limits and a record of each endpoint and query time inside the report, so a reader can see where each number came from.

| What DAMMA needs | Endpoint | Where |
|---|---|---|
| Identify a Solana token from its contract address | `/coins/solana/contract/{address}` | `src/lib/coingecko/market.ts` |
| Identify a native coin (BTC, ETH, SOL and a short fixed list) | `/coins/{id}` | `market.ts`, `native.ts` |
| Tokens not listed as coins (DEX only) | `/onchain/networks/solana/tokens/{address}/info` and `/pools` | `market.ts` |
| Price, market cap and volume at the publication time | `/coins/{id}/market_chart/range` | `market.ts` |
| Hourly price range before publication ("fell to $X") | `/coins/{id}/ohlc/range` | `market.ts` |
| Price, volume and liquidity of DEX-only tokens | `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | `market.ts` |
| Find a token named in a short post, and its official links | `/search`, `/onchain/search/pools` | `src/lib/coingecko/search.ts` |

How a claim is checked (step 5): each claim is compared with the CoinGecko value closest to the publication time, within fixed tolerances (`src/lib/check/tolerances.ts`). A result "concludes" only with a data point close to that time; otherwise it only "indicates", and data too far away makes it inconclusive. Volume and liquidity never conclude, because reported volume can include wash trading. Opinions, predictions, derivatives and chart levels are listed as not checkable, with the reason. For a prediction, the report shows the token's CoinGecko price when the report was made.

Other public sources, outside CoinGecko: SEC EDGAR (13F filings, for posts about US fund trades), brapi.dev (daily closes of B3 and US stocks) and Banco Central do Brasil SGS (Selic target).

## How Solana is used

Solana is where a report becomes tamper-evident.

1. Each report is turned into canonical JSON (keys sorted, no spaces, `src/lib/report/canonical.ts`) and its SHA-256 is computed. The hash is shown on the report page, next to a link to the raw JSON, so anyone can recompute it.
2. The hash is anchored on Solana devnet in a transaction signed and paid by DAMMA as the issuer. The report itself stays off chain; only the hash goes on chain.
3. Anyone can check a report: read the record on chain, recompute the hash from the report's JSON and compare. If one character of the report changed, the hashes no longer match.

_To be completed: program used, signers, an explorer link to a real devnet transaction, and how to run the check._

## Screenshots

_To be completed (2 to 4 screenshots or GIFs). Suggested set:_

1. _Check a text: a pasted article with the claims found, before review._
2. _The report: the badge at the top, points of attention, one card per checked number._
3. _Check a post: an insider-trade post with the 13F estimate and the "since the quarter end" warning._
4. _The Solana record: the report hash, its devnet transaction and the check that both match._

## Test results

Automated tests: **166 tests, all passing** (`npm test`, run on 13 December 2026). They cover claim extraction and its validation, the check engine and tolerances, CoinGecko data series, provenance (sources, authors, quoted people, conflict of interest), the thematic blocks, the post check, the canonical JSON and hash, and the database.

Real texts (12 December 2026, `tests/results/`): 9 real headlines from CoinGecko's news feed, checked against CoinGecko data.

| Run | Texts with checks | Claims | Confirmed | Inaccurate | Inconclusive |
|---|---|---|---|---|---|
| First run | 8 | 10 | 1 | 4 | 5 |
| After fixes (qualifiers such as "over", price range of the last hour, retry) | 7 | 9 | 3 | 0 | 6 |

In the first run, the "inaccurate" results were mostly false accusations by DAMMA: for example, "up over 21%" was read as exactly 21%. One of them was a test artifact (a contract address given to the wrong token). After the fixes, no claim was marked inaccurate. Two texts did not run the second time because of the free daily quota of the language model.

Golden cases: fixed expectations on real and synthetic texts, rerun after every change (see [Golden cases](#golden-cases-casos-ouro) below).

## Limitations

- **Not investment advice, not a rating.** A report speaks about claims, never about the person or the outlet. The reputational block only counts earlier reports.
- **When in doubt, the report does not accuse.** Conflicting signals become inconclusive; volume and liquidity only "indicate".
- **Coverage.** Crypto claims are checked only for Solana tokens identified by contract address and a short list of native coins, in US dollars. Brazilian market numbers are checked only for B3 stocks, Ibovespa and the Selic target.
- **Short posts.** US fund trades are checked against 13F filings, which show positions at the quarter end, not trade dates or prices: trade values are estimates and are labeled as such.
- **Not checked in this version:** author identity, the content of cited sources, AI-generated content, earlier versions and copies of the text, and whether most cited laws are still in force. Each appears in the report as not checked.
- **Estimates to calibrate.** Tolerances, the time windows and the risk thresholds for tokens were set for this demo and still need a larger test base.
- **News sites.** Some news sites block automated reading; then the alteration and byline checks come out as not checked.
- **Free quotas.** The language models run on free tiers (about 25 full reports a day). Repeated texts are served from the database without new calls.
- **Solana devnet.** Reports are anchored on devnet, not mainnet, for this demo.

---

Data provided by [CoinGecko](https://www.coingecko.com).

## Golden cases (casos-ouro)

Guide in Portuguese: [docs/casos-ouro.md](docs/casos-ouro.md). Fixed expectations on real and synthetic texts, checked after every change (`tests/golden/casos-ouro-v0.json`, runner `scripts/golden.ts`). Real texts are not in this repository (copyright).

```bash
# replay: model answers only from the cache, no tokens spent (run after every change)
NODE_USE_ENV_PROXY=1 EXTRACTION_CACHE_DIR=<cache folder> npx tsx scripts/golden.ts <folder with the texts>
# live: calls the models and refreshes the cache (once a day and before the demo)
NODE_USE_ENV_PROXY=1 EXTRACTION_CACHE_DIR=<cache folder> npx tsx scripts/golden.ts <folder with the texts> --live --out result.json
```

`ok` = passes; `open` = known failure not fixed yet; `FIXED` = a known failure now passes; `FAIL` = regression (exit code 1).
