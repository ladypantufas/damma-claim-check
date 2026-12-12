// Author check (guide 5.4): is the handle the token project's official
// account? Compared with the Twitter/X handle CoinGecko lists for the token.
// Describes public records only, never the person.

import { cleanTwitterHandle } from "../coingecko/market";

export type AuthorStatus = "official_project_account" | "third_party" | "unknown";

export interface AuthorResult {
  handle: string | null;
  status: AuthorStatus;
  criterion: string;
  /** Official handles CoinGecko lists for the tokens in the text. */
  official_handles: { token: string; handle: string | null }[];
}

export function checkAuthor(
  rawHandle: string | null,
  tokens: { label: string; official_twitter: string | null }[],
): AuthorResult {
  const handle = cleanTwitterHandle(rawHandle ?? "");
  const official_handles = tokens.map((t) => ({ token: t.label, handle: t.official_twitter }));
  const base = { handle: handle ? `@${handle}` : null, official_handles };
  if (!handle) {
    const criterion = rawHandle?.trim() ? "The author handle given is not a valid X/Twitter handle." : "No author handle was given.";
    return { ...base, status: "unknown", criterion };
  }
  if (tokens.length === 0) {
    return { ...base, status: "unknown", criterion: "No token in the text could be identified, so there is no official account to compare with." };
  }
  const match = tokens.find((t) => t.official_twitter?.toLowerCase() === handle.toLowerCase());
  if (match) {
    return { ...base, status: "official_project_account", criterion: `@${handle} is the X/Twitter account CoinGecko lists for ${match.label}.` };
  }
  const listed = tokens.filter((t) => t.official_twitter);
  if (listed.length === 0) {
    return { ...base, status: "unknown", criterion: "CoinGecko lists no X/Twitter account for the tokens in the text." };
  }
  return {
    ...base,
    status: "third_party",
    criterion: `@${handle} is not the X/Twitter account CoinGecko lists for ${listed.map((t) => `${t.label} (@${t.official_twitter})`).join(", ")}.`,
  };
}
