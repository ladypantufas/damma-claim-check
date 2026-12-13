# DAMMA Claim Check

A verified news layer for Solana tokens. DAMMA Claim Check extracts the numeric market claims in a post or article (price, % change, market cap, volume, liquidity), checks each one against CoinGecko data at the time of publication, and issues a public report whose SHA-256 hash is anchored on Solana.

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

_To be completed._

## How Solana is used

_To be completed._

## Screenshots

_To be completed (2 to 4 screenshots or GIFs)._

## Test results

_To be completed._

## Limitations

_To be completed._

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
