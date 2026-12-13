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

Solana is where a report becomes tamper-evident. The report stays off chain; its SHA-256 goes on chain, and anyone can compare the two without trusting DAMMA.

1. **Hash.** Each report is turned into canonical JSON (keys sorted, no spaces, `src/lib/report/canonical-json.ts`) and its SHA-256 is computed. The hash is shown on the report page, next to a link to the raw JSON (`/api/report/{id}`).
2. **Registration.** On the report page, **Register on Solana (devnet)** writes the hash in a transaction with a single [SPL Memo](https://spl.solana.com/memo) instruction (program `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`). The memo text is `DAMMA claimcheck v1 <sha256>`.
   - **Two signers: requested by the user, issued by DAMMA.** The DAMMA issuer pays the fee and signs on the server. Its key is kept only in the host's environment settings, never in the code. The user's DAMMA Wallet co-signs in the browser: a devnet key pair kept in that browser, with no funds needed.
   - **Checks before sending.** The server takes the hash from its database, never from the browser. It only sends a transaction with one memo carrying this report's hash, paid by the issuer and with both signatures valid.
   - **Devnet only.** A mainnet RPC is refused.
   - **Stored apart.** The registration is saved in its own table, so registering never changes the hash it registers.
   - **Cost.** 10,000 lamports (0.00001 SOL) per registration on devnet, the base fee for two signatures. Limited to 5 per network per hour and 50 a day in total.
3. **Check it yourself.** You need the report's JSON and the transaction signature, both shown on the report page.
   - **In a browser:** open `/verify?id=<report id>` (link **Verify it yourself** on the report). The page reads the transaction straight from Solana devnet's public RPC, not from DAMMA, recomputes the SHA-256 in the browser and compares.
   - **In a terminal:**

     ```bash
     npm run verify -- https://<host>/api/report/<id> <signature> 36ZoXFwxbvrHYq9p3uYGt8ncT8mVMypSoQtWDvb49e4W
     ```

     It exits with code 0 when every check passes and 1 when one fails. Change one character of the report and the hash check fails.

| | |
|---|---|
| DAMMA issuer (devnet) | [`36ZoXFwxbvrHYq9p3uYGt8ncT8mVMypSoQtWDvb49e4W`](https://explorer.solana.com/address/36ZoXFwxbvrHYq9p3uYGt8ncT8mVMypSoQtWDvb49e4W?cluster=devnet) |
| Example registration (13 Dec 2026) | [`54EdDkjQ…dp7KYxi`](https://explorer.solana.com/tx/54EdDkjQEoSgWTxAxfWTcA5JHHnR3aFKzxM4cRDG9eJ7GHGZwK7XwrJMmBPwhBUw1LRfDy1Wk1qNiwti8dp7KYxi?cluster=devnet) |
| Memo of the example | `DAMMA claimcheck v1 0568bffeb620ac11b2fd5058bd4fe677dc1802486d559041a91e90b564965462` |

What `npm run verify` printed for the example:

```
OK   Transaction confirmed on Solana devnet
OK   It carries one DAMMA memo
OK   The memo hash equals the SHA-256 of this report
OK   Issued (paid and signed) by DAMMA
VERIFIED: this report is the one registered on Solana devnet.
```

The same report with "250" changed to "260" fails the third check (`NOT VERIFIED`).

Code: `src/lib/solana/register.ts` (build, check and confirm the transaction), `src/app/api/register/route.ts`, `src/components/RegisterPanel.tsx`, `src/lib/solana/verify.ts`, `src/app/verify/page.tsx` and `scripts/verify.ts`. To run your own issuer: `npm run issuer:new` writes a new key to `.env.local` without printing it. Then fund the printed address at [faucet.solana.com](https://faucet.solana.com) (devnet).

## Screenshots

_To be completed (2 to 4 screenshots or GIFs). Suggested set:_

1. _Check a text: a pasted article with the claims found, before review._
2. _The report: the badge at the top, points of attention, one card per checked number._
3. _Check a post: an insider-trade post with the 13F estimate and the "since the quarter end" warning._
4. _The Solana record: the report hash, its devnet transaction and the `/verify` page showing both match._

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
