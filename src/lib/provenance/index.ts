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
import { segmentText, type Segmentation } from "./segment";
import { parseArticle, type ArticleImage } from "../article/parse";

export interface ProvenanceInput {
  text: string;
  author_handle: string | null;
  article_url: string | null;
  /** Extra addresses from the review step. Addresses written in the text are always used. */
  contract_addresses?: string[];
  /** "link": the text was read from article_url by DAMMA (13/12/2026); "pasted": typed or pasted by the person. */
  text_source?: "link" | "pasted";
}

/** What the article page itself declares, kept because pasting loses it (13/12/2026). */
export interface PageMetadata {
  title: string | null;
  authors: string[];
  authors_from: string;
  published_at: string | null;
  published_at_from: string;
  modified_at: string | null;
  site_name: string | null;
  /** Images on the page: listed, not analyzed (no validated detector is used). */
  images: ArticleImage[];
  external_links: number;
}

export interface ProvenanceResult {
  /**
   * Step 1a: the article separated from the page (byline, dates, ads, related headlines).
   * article_text = the body; steps 3 to 5 read it.
   * Missing in results made before 13/12/2026.
   */
  segmentation?: Segmentation & { article_text: string };
  /** Missing when no link was given, the page could not be read, or in results made before 13/12/2026. */
  page_metadata?: PageMetadata;
  text_source?: "link" | "pasted";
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

/** Site of a link, without subdomains (lp.moneytimes.com.br and www.moneytimes.com.br are the same outlet). */
const hostOf = (u: string | null): string | null => {
  try {
    if (!u) return null;
    const labels = new URL(u).hostname.toLowerCase().split(".");
    const twoLevelTld = labels.length > 2 && labels.at(-1)!.length === 2 && /^(com|org|gov|net|edu|co|ac)$/.test(labels.at(-2)!);
    return labels.slice(twoLevelTld ? -3 : -2).join(".");
  } catch {
    return null;
  }
};

function safeParse(html: string, url: string) {
  try {
    return parseArticle(html, url);
  } catch {
    return null;
  }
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
  const parsed = page.ok ? safeParse(page.html, page.final_url ?? input.article_url ?? "") : null;
  const articleHost = hostOf(page.final_url ?? input.article_url);
  const externalLinks = (parsed?.links ?? []).filter((l) => hostOf(l.href) !== articleHost);
  // Step 1a: only the article body goes to the out-of-context check and to step 3 (fix for F01-F03, 13/12/2026).
  const seg = segmentText(input.text);
  const integrity = { ...checkIntegrity(input.text, page), out_of_context: await outOfContext(seg.body_text) };
  if (input.text_source === "link" && integrity.alteration.status !== "not_checked") {
    integrity.alteration.detail +=
      integrity.alteration.status === "matches_source"
        ? " The text was read from this page by DAMMA, so this confirms it was not edited before the check."
        : " The text was read from this page by DAMMA and then edited before the check.";
  }
  // Sentences the model flags as possibly out of context stay in the article: the flag is uncertain and
  // hiding an article sentence is worse (a real test on 13/12/2026 flagged two article sentences).
  // Only the fixed-rule page elements leave it. AU5 still skips both, as approved on 12/12/2026.
  const article_text = seg.body_text;
  const ignored = [...seg.page_elements.map((p) => p.quote), ...integrity.out_of_context.flags.map((f) => f.quote)];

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
  const sources = citedSources(article_text, {
    websites: resolved.flatMap((t) => t.official_websites),
    twitter: resolved.map((t) => t.official_twitter).filter((h): h is string => !!h),
  }).concat(citedLegalSources(article_text));
  // Links in the article body are sources the pasted text loses (13/12/2026). Links to the outlet itself are left out.
  const known = new Set(sources.map((s) => s.ref));
  const linked = citedSources(externalLinks.map((l) => l.href).join(" "), {
    websites: resolved.flatMap((t) => t.official_websites),
    twitter: resolved.map((t) => t.official_twitter).filter((h): h is string => !!h),
  })
    .filter((s) => !known.has(s.ref))
    .map((s) => {
      const anchor = externalLinks.find((l) => l.href === s.ref)?.text;
      return { ...s, criterion: `Linked in the article body${anchor ? ` ("${anchor}")` : ""}. ${s.criterion}` };
    });
  sources.push(...linked);

  return {
    segmentation: { ...seg, article_text },
    ...(input.text_source ? { text_source: input.text_source } : {}),
    ...(parsed
      ? {
          page_metadata: {
            title: parsed.title,
            authors: parsed.authors,
            authors_from: parsed.metadata_source.authors,
            published_at: parsed.published_at,
            published_at_from: parsed.metadata_source.published_at,
            modified_at: parsed.modified_at,
            site_name: parsed.site_name,
            images: parsed.images,
            external_links: externalLinks.length,
          },
        }
      : {}),
    integrity,
    authorship: {
      author,
      sources,
      conflict_of_interest: checkConflictOfInterest(input.text, true, ignored),
      byline: checkByline(page, input.article_url),
      statements: await statements(article_text),
    },
    tokens: resolved.map((t) => ({ contract_address: t.contract_address ?? "", name: t.name, symbol: t.symbol, coingecko_id: t.coingecko_id })),
    token_errors,
    data_sources: resolved.flatMap((t) => t.sources),
    started_at,
    finished_at: now().toISOString(),
  };
}
