// Steps 2 and 3 of the DAMMA method (alterations; sources and authors).
// They run before the News block and never depend on its verdicts. The only
// input shared with it is the token's contract address, taken from the text
// or added by the person, to know the project's official accounts.

import { CoinGeckoError } from "../coingecko/client";
import { resolveToken, type DataSource, type ResolvedToken } from "../coingecko/market";
import { checkAuthor, type AuthorResult } from "./author";
import { checkByline, type BylineResult } from "./byline";
import { checkConflictOfInterest, type ConflictResult } from "./disclosures";
import { checkStatements, type StatementsResult } from "./statements";
import { checkOutOfContext, type OutOfContextResult } from "./context";
import { checkIntegrity, type IntegrityResult } from "./integrity";
import { fetchPublicPage, type PageResult } from "./page";
import { citedLegalSources, citedSources, type CitedSource } from "./sources";

export interface ProvenanceInput {
  text: string;
  author_handle: string | null;
  article_url: string | null;
  /** Extra addresses from the review step. Addresses written in the text are always used. */
  contract_addresses?: string[];
}

export interface ProvenanceResult {
  integrity: IntegrityResult & { out_of_context: OutOfContextResult };
  authorship: {
    author: AuthorResult;
    sources: CitedSource[];
    conflict_of_interest: ConflictResult;
    byline: BylineResult;
    /** People and organizations quoted in the text, and opinions on any subject. */
    statements: StatementsResult;
  };
  tokens: { contract_address: string; name: string | null; symbol: string | null; coingecko_id: string | null }[];
  /** Tokens that could not be looked up, with the reason. */
  token_errors: { contract_address: string; reason: string }[];
  data_sources: DataSource[];
  started_at: string;
  finished_at: string;
}

const ADDRESS_IN_TEXT = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_TOKENS = 5;

export function addressesIn(text: string, extra: string[] = []): string[] {
  const found = [...(text.match(ADDRESS_IN_TEXT) ?? []), ...extra.map((a) => a.trim())].filter((a) => SOLANA_ADDRESS.test(a));
  return [...new Set(found)].slice(0, MAX_TOKENS);
}

interface Deps {
  resolve?: (address: string) => Promise<ResolvedToken>;
  fetchPage?: (url: string | null) => Promise<PageResult>;
  outOfContext?: (text: string) => Promise<OutOfContextResult>;
  statements?: (text: string) => Promise<StatementsResult>;
  now?: () => Date;
}

export async function runProvenance(input: ProvenanceInput, deps: Deps = {}): Promise<ProvenanceResult> {
  const { resolve = resolveToken, fetchPage = fetchPublicPage, outOfContext = checkOutOfContext, statements = checkStatements, now = () => new Date() } = deps;
  const started_at = now().toISOString();

  const page = await fetchPage(input.article_url);
  const integrity = { ...checkIntegrity(input.text, page), out_of_context: await outOfContext(input.text) };

  const resolved: ResolvedToken[] = [];
  const token_errors: ProvenanceResult["token_errors"] = [];
  for (const address of addressesIn(input.text, input.contract_addresses)) {
    try {
      resolved.push(await resolve(address));
    } catch (e) {
      const reason = e instanceof CoinGeckoError && e.kind === "not_found" ? "Not found on CoinGecko." : `CoinGecko lookup failed (${(e as Error).message.slice(0, 120)}).`;
      token_errors.push({ contract_address: address, reason });
    }
  }
  const label = (t: ResolvedToken) => t.symbol?.toUpperCase() ?? t.name ?? t.contract_address ?? t.coingecko_id ?? "token";

  const author = checkAuthor(input.author_handle, resolved.map((t) => ({ label: label(t), official_twitter: t.official_twitter })));
  if (token_errors.length && author.status !== "official_project_account" && input.author_handle) {
    author.criterion += " Some tokens could not be looked up, so the result may be incomplete.";
  }
  const sources = citedSources(input.text, {
    websites: resolved.flatMap((t) => t.official_websites),
    twitter: resolved.map((t) => t.official_twitter).filter((h): h is string => !!h),
  }).concat(citedLegalSources(input.text));

  return {
    integrity,
    authorship: {
      author,
      sources,
      conflict_of_interest: checkConflictOfInterest(input.text, true, integrity.out_of_context.flags.map((f) => f.quote)),
      byline: checkByline(page, input.article_url),
      statements: await statements(input.text),
    },
    tokens: resolved.map((t) => ({ contract_address: t.contract_address ?? "", name: t.name, symbol: t.symbol, coingecko_id: t.coingecko_id })),
    token_errors,
    data_sources: resolved.flatMap((t) => t.sources),
    started_at,
    finished_at: now().toISOString(),
  };
}
