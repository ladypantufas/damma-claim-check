# DAMMA Claim Check

A verified news layer for Solana tokens and market news. DAMMA Claim Check reads an article (from its link or pasted text) or a short post, extracts the market numbers in it (price, % change, market cap, volume, liquidity, B3 stocks, Ibovespa, Selic, US insider trades), checks each one against public market data at the time of publication, and issues a public report whose SHA-256 hash can be registered on **Solana devnet** with an SPL Memo.

Built for the **Long Tail: CoinGecko API Hackathon on Solana** (Superteam Earn), track **Analytics, Data & Media**. Built during the hackathon, starting 1 December 2026.

> Not investment advice. This report verifies factual claims against market data only.

## How a report is built

The report follows the DAMMA method, in this order:

1. **Extraction**: the article is read from its link (or pasted), and the article body is separated from the page (byline and date become metadata; ads and "read also" headlines are ignored). Two language models on Groq (`openai/gpt-oss-120b` and `qwen/qwen3.8-27b`) extract the claims in parallel; a claim found by only one goes to human review. Gemini is the reserve model. Every claim must quote the text: anything not in the text is dropped.
2. **Alterations**: pasted text vs. the page at the link, sentences that may come from another context, conclusions stated as fact without data, old texts and cited rules no longer in force.
3. **Sources and authors**: author vs. the token's official account on CoinGecko, sources cited, conflict-of-interest phrases, people quoted (items found by fixed rules; the model only answers closed questions), interested sources, opinions listed as not checkable.
4. **Thematic blocks**, which run together: News (crypto), Brazilian market (B3, Ibovespa, Selic), Journalistic (up to 5 factual statements and the source the text gives) and Reputational (a plain count of earlier reports from the same outlet or author, not a rating).
5. **Cross-check** with market data: CoinGecko for crypto, brapi.dev and Banco Central do Brasil for Brazil, SEC EDGAR 13F for US insider trades.
6. **Report**: public page at `/report/{id}` with verdicts, method, limitations and the SHA-256 hash of the canonical JSON.
7. **Registration**: the hash goes on Solana devnet in an SPL Memo (see below).

A second page, `/post`, checks a short post of any asset (crypto, stocks, insider trades) with rules and public data only.

Verdicts include `confirmed`, `overstated`, `inaccurate`, `differs_from_coingecko` (volume), `differs_from_cited_source` (the text names its own data source; the report shows what diverges), `inconclusive` (with the reason) and `not_checkable` (opinion, prediction, derivatives, ETF flows, price-level analysis). Numbers left unchecked are shown as such.

## Setup

Requirements: Node.js 22 or newer (uses the built-in SQLite module) and npm.

```bash
git clone https://github.com/ladypantufas/damma-claim-check
cd damma-claim-check
npm install
cp .env.example .env.local   # then fill in your own keys
npm run dev                  # open http://localhost:3000/check or /post
npm test                     # unit tests, no network needed
```

Keys and settings (server-side only, never commit them; every line is explained in `.env.example`):

| Variable | Needed for |
|---|---|
| `GROQ_API_KEY` | Claim extraction, context and people quoted |
| `COINGECKO_API_KEY` | Crypto market data (Pro API) |
| `BRAPI_API_KEY` | Brazilian and US stock daily closes, Ibovespa |
| `GEMINI_API_KEY` | Optional reserve model |
| `SEC_CONTACT_EMAIL` | SEC EDGAR asks every client for a contact e-mail (13F checks) |
| `DAMMA_ISSUER_SECRET_KEY`, `SOLANA_RPC_URL` | Solana devnet registration (`npm run issuer:new` creates the key) |
| `DATABASE_URL` | Neon Postgres for hosting; empty = local SQLite |
| `RATE_LIMIT` | Per-IP limit on routes that spend quota (on by default) |

The Banco Central SGS API needs no key. Behind an HTTPS proxy, start Node with `NODE_USE_ENV_PROXY=1`.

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

## How CoinGecko API is used

All calls go through one client with a cache (`src/lib/coingecko/client.ts`). Endpoints used:

| Endpoint | Used for |
|---|---|
| `/coins/solana/contract/{address}` | Resolve a Solana token by contract address (name, symbol, CoinGecko id, official X/Twitter handle and homepage) |
| `/onchain/networks/solana/tokens/{address}/info` | Token info for tokens not in the main CoinGecko catalog |
| `/onchain/networks/solana/tokens/{address}/pools` | Main liquidity pool of the token |
| `/coins/{id}` | Major native coins (BTC, ETH, SOL and 7 more), from a fixed list of ids, never by loose symbol search |
| `/coins/{id}/market_chart/range` | Price, market cap and volume at the time of publication |
| `/coins/{id}/ohlc/range` | Hourly price range: a price claim is compared with the high and low of the hour before publication |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hourly candles for on-chain (DEX) tokens and pool liquidity |
| `/search`, `/onchain/search/pools` | Find a token named in a post by exact ticker; when a ticker is shared, the candidates are shown and the person picks one |

Tolerances are in one file (`src/lib/check/tolerances.ts`): price 2%, % change 3 points, market cap 5%, volume and liquidity 15%. Volume and liquidity are always "indicates", never "concludes", because volume differs between sources.

## How Solana is used

- **Tokens**: Solana tokens are identified by contract address (SPL mint) through CoinGecko's Solana endpoints above.
- **Registration**: the report's SHA-256 goes on **Solana devnet** in an **SPL Memo** (`DAMMA claimcheck v1 <sha256>`). DAMMA is the issuer: it pays and signs on the server with `DAMMA_ISSUER_SECRET_KEY`; the user's DAMMA Wallet co-signs in the browser ("request of the user, report of DAMMA"). The report page links to the transaction on Solana Explorer (`src/lib/solana`, `POST /api/register`).
- **Devnet only**: a mainnet RPC is refused by the code.
- **Not built yet**: NFT of the report.

## Screenshots

Still to add:

- [ ] `/check` with an article link
- [ ] Public report page (`/report/{id}`) for a crypto article
- [ ] Brazilian market block in a report
- [ ] `/post` result
- [ ] Solana registration with the Explorer link

## Test results

- Unit tests: `npm test`, **174 of 174 passing** (13/12/2026). They use synthetic inputs and never call the network.
- Golden cases (real and synthetic texts with fixed expectations): see [Golden cases](#golden-cases-casos-ouro) and the Portuguese guide.
- Real runs on 12 and 13/12/2026 (texts kept outside this repository, copyright): crypto article (BSC News, WIF/BONK) 7 of 8 claims confirmed, 1 volume differs from CoinGecko; Brazilian article (Seu Dinheiro, Ibovespa week of 7 to 11/12/2026) 20 numbers, 9 confirmed including Selic 13.75%, 1 inaccurate (Ibovespa close written 1,000 points off), 2 differ from the source the text cites, 8 inconclusive (10 assets per report on the free data plan).

## Limitations

- **Free quotas**: Groq `gpt-oss-120b` has 200,000 tokens per day on the free plan; brapi free has 1,000 requests per month and 10 assets per report. Limits per IP are estimates for the demo (`src/lib/ratelimit`).
- **Some news pages cannot be read** from the server; then integrity and byline checks show `not_checked`.
- **Crypto**: USD claims only. Tokens need a Solana contract address, except the 10 native coins in the fixed list.
- **13F** shows positions on the last day of the quarter only: not the day or price of a trade.
- **"Week"** in the Brazilian block is read as the publication week; other definitions can differ slightly.
- **AI-generated content** is not detected yet, and plagiarism or earlier versions of the text are not checked.
- **Journalistic facts** are listed with the source the text gives; they are not checked against other sources in this version.
- **Language models can miss claims**; claims found by only one model go to human review.
- **Solana registration is devnet only**; no NFT yet.

## License

Licensed under the [Apache License 2.0](LICENSE).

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

Data provided by [CoinGecko](https://www.coingecko.com). Market data also from [brapi.dev](https://brapi.dev), Banco Central do Brasil (SGS, ODbL) and SEC EDGAR.
