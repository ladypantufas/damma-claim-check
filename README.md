# DAMMA Claim Check

A verified news layer for Solana tokens. DAMMA Claim Check extracts the numeric market claims in a post or article (price, % change, market cap, volume, liquidity), checks each one against CoinGecko data at the time of publication, and issues a public report with a SHA-256 hash. Anchoring that hash on Solana is planned but **not wired yet** (see [How Solana is used](#how-solana-is-used)).

Built for the **Long Tail: CoinGecko API Hackathon on Solana** (Superteam Earn), track **Analytics, Data & Media**. Built during the hackathon, starting 1 December 2026.

> Not investment advice. This report verifies factual claims against market data only.

## How a report is built

The report follows the DAMMA method, in this order:

1. **Extraction**: two language models on Groq (`openai/gpt-oss-120b` and `qwen/qwen3.8-27b`) read the text in parallel. A claim found by both is marked "found by both"; a claim found by one goes to human review. Gemini is the reserve model. Every claim must quote the text: anything not in the text is dropped.
   - Step 1a, when the text is a copied web page, the article body is separated from the page first. Byline and date become metadata; ad markers, section labels and "read also" headlines are listed as ignored page elements. Steps 2 to 5 read only the article body.
2. **Alterations**: pasted text vs. the page at the link, sentences that may come from another context (ads, "read also"), and conclusions stated as fact without data in the text.
3. **Sources and authors**: author vs. the token's official account on CoinGecko, sources cited, conflict-of-interest phrases, statements attributed to people (with "interested source" when the speaker works for the company), opinions listed as not checkable.
4. **Thematic blocks**, which run together: News (crypto market numbers), Brazilian market (B3 stocks, Ibovespa, Selic), Journalistic (up to 5 factual statements and the source the text gives) and Reputational (a plain count of earlier reports from the same outlet or author, not a rating).
5. **Cross-check** with market data: CoinGecko for crypto, brapi.dev and Banco Central do Brasil for the Brazilian block.
6. **Report**: public page at `/report/{id}` with verdicts, method, limitations and the SHA-256 hash of the canonical JSON (RFC 8785 style).

Verdicts: `confirmed`, `overstated`, `inaccurate`, `differs_from_coingecko` (volume), `differs_from_cited_source` (the text names its own data source), `inconclusive` (with the reason) and `not_checkable` (opinion, prediction, derivatives, ETF fund flows, buyer/seller order flow, price-level analysis).

## Setup

Requirements: Node.js 22 or newer (uses the built-in SQLite module) and npm.

```bash
git clone https://github.com/ladypantufas/damma-claim-check
cd damma-claim-check
npm install
cp .env.example .env.local   # then fill in your own keys
npm run dev                  # open http://localhost:3000/check
npm test                     # unit tests, no network needed
```

Keys (server-side only, never commit them):

| Variable | Needed for | Where to get it |
|---|---|---|
| `GROQ_API_KEY` | Claim extraction, context and statements | console.groq.com (free plan works) |
| `COINGECKO_API_KEY` | Crypto market data (Pro API) | CoinGecko (hackathon Analyst plan) |
| `BRAPI_API_KEY` | Brazilian stocks and Ibovespa | brapi.dev (free plan) |
| `GEMINI_API_KEY` | Optional reserve model | Google AI Studio |

The Banco Central SGS API needs no key. Without `DATABASE_URL` the app uses a local SQLite file in `.data/`; set it to a Neon Postgres connection string for hosting. Behind an HTTPS proxy, start Node with `NODE_USE_ENV_PROXY=1`.

Other switches: `CROSS_CHECK=off` (Gemini first instead of the two Groq models), `REPORT_BLOCKS` (blocks on by default), `GROQ_REASONING_EFFORT` (`low` by default for extraction; the statements call uses `medium` because `low` missed most quotes in our test).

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

All calls go through one client with an in-memory cache (`src/lib/coingecko/client.ts`). Endpoints used:

| Endpoint | Used for |
|---|---|
| `/coins/solana/contract/{address}` | Resolve a Solana token by contract address (name, symbol, CoinGecko id, official X/Twitter handle and homepage) |
| `/onchain/networks/solana/tokens/{address}/info` | Token info for tokens not listed on the main CoinGecko catalog |
| `/onchain/networks/solana/tokens/{address}/pools` | Main liquidity pool of the token |
| `/coins/{id}/market_chart/range` | Price, market cap and volume at the time of publication |
| `/coins/{id}/ohlc/range` | Hourly price range, so a price claim is compared with the high and low of the hour before publication |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hourly candles for on-chain (DEX) tokens and pool liquidity |

Tolerances are in one file (`src/lib/check/tolerances.ts`): price 2%, % change 3 points, market cap 5%, volume and liquidity 15%. Volume and liquidity are always "indicates", never "concludes", because volume differs between sources. Data more than 2 hours away from the claim time gives `inconclusive`.

## How Solana is used

What works today:

- **Solana tokens** are identified by **contract address** (SPL mint), through CoinGecko's Solana endpoints above. Major native coins (BTC, ETH, SOL, XRP, BNB, ADA, DOGE, TRX, LTC, AVAX) are also checked, through a fixed list of CoinGecko ids, never by loose symbol search.
- Every report has a **SHA-256 hash** of its canonical JSON, shown on the report page, so anyone can recompute it.

Not wired yet:

- **Writing the hash on Solana** (SPL Memo on devnet, signed by a DAMMA issuer key on the server) is designed but **not implemented** in this repository. No transaction is sent today.
- **NFT of the report** and the minimal DAMMA wallet are planned, not built.

## Screenshots

Still to add:

- [ ] `/check` page with a pasted text
- [ ] Public report page (`/report/{id}`) for a crypto article
- [ ] Brazilian market block in a report (B3 and Ibovespa)
- [ ] Hash section of the report

## Test results

Unit tests: `npm test`, **128 of 128 passing** (13/12/2026). They use synthetic inputs written by the team and never call the network.

Real runs (12 and 13/12/2026, results kept outside this repository because the article texts are copyrighted):

- **Extraction, 10 synthetic cases**: 10/10 with the two Groq models, with reasoning effort `low` and `medium`.
- **Crypto article (BSC News, WIF/BONK)**: 8 claims, 7 confirmed, 1 volume that differs from CoinGecko.
- **Brazilian article (Seu Dinheiro, Ibovespa week of 7 to 11/12/2026)**: 20 numbers; 9 confirmed (Ibovespa -3%, 7 stocks, Selic 13.75%), 1 inaccurate (Ibovespa close written as 164,174.38 points; brapi gives 165,174.38), 2 differ from the cited source (Investing), 8 inconclusive (limit of 10 assets per report on the free data plan).
- **Golden cases**, live run on 5 real texts after the page/article separation: 19 of 26 expectations pass (12 before), 0 regressions (13/12/2026).
- **Non-market articles (BBC, DPC)**: only the journalistic and reputational blocks run; statements, interested sources and out-of-context sentences found.

## Limitations

- **Solana anchoring is not live**: reports have a hash, but it is not written on chain yet.
- **News pages may not be readable** from the server; then integrity and byline checks show `not_checked`.
- **Free quotas**: Groq `gpt-oss-120b` has 200,000 tokens per day (about 20 to 30 reports); brapi free has 1,000 requests per month and 10 assets per report.
- **Only USD claims** for crypto. Other tokens need a Solana contract address; only the 10 native coins in the fixed list are checked without one.
- **"Week"** in the Brazilian block is read as the publication week; other definitions can differ slightly.
- **AI-generated content** is not detected yet (`not_checked`), and plagiarism or earlier versions of the text are not checked.
- **Journalistic facts** are listed with the source the text gives; they are not checked against other sources in this version.
- **Language models can miss claims**; that is why claims found by only one model go to human review.


## Golden cases (casos-ouro)

Guide in Portuguese: [docs/casos-ouro.md](docs/casos-ouro.md). Fixed expectations on real and synthetic texts, checked after every change (`tests/golden/casos-ouro-v0.json`, runner `scripts/golden.ts`). Real texts are not in this repository (copyright).

```bash
# replay: model answers only from the cache, no tokens spent (run after every change)
NODE_USE_ENV_PROXY=1 EXTRACTION_CACHE_DIR=<cache folder> npx tsx scripts/golden.ts <folder with the texts>
# live: calls the models and refreshes the cache (once a day and before the demo)
NODE_USE_ENV_PROXY=1 EXTRACTION_CACHE_DIR=<cache folder> npx tsx scripts/golden.ts <folder with the texts> --live --out result.json
```

`ok` = passes; `open` = known failure not fixed yet; `FIXED` = a known failure now passes; `FAIL` = regression (exit code 1).

---

Data provided by [CoinGecko](https://www.coingecko.com). Brazilian market data from [brapi.dev](https://brapi.dev) and Banco Central do Brasil (SGS, ODbL).
