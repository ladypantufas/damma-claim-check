// Step 4, journalistic block, lean version (approved by the team 12/12/2026), ported
// from the November 2026 methodology: CF1 lists up to 5 verifiable factual statements;
// for each, the report says which source the text itself gives (a person or organization
// quoted, or a link). CF2 to CF4 (published fact-checks, evidence, verdict) need a web
// search and are "not checked in this version". Never "false": only what was or was not checked.

import type { AttributedStatement, FactStatement } from "../provenance/statements";
import type { CitedSource } from "../provenance/sources";

export interface JournalisticFact {
  id: string;
  quote: string;
  kind: FactStatement["kind"];
  source_in_text: string | null;
  check: "not_checked";
  detail: string;
}

export interface JournalisticBlock {
  facts: JournalisticFact[];
  not_run: { rule: string; name: string; reason: string }[];
}

const NOT_RUN = [
  { rule: "CF2", name: "Published fact-checks", reason: "Needs a search in fact-checking agencies; not in this version." },
  { rule: "CF3", name: "Evidence", reason: "Needs a web search for sources; not in this version." },
  { rule: "CF4", name: "Verdict", reason: "Depends on CF3; not in this version." },
];

// Attribution words written in the sentence itself (PT and EN). We only point to them; we never name who.
const ATTRIBUTION = /\b(afirmou|disse|declarou|informou|segundo|de acordo com|conforme|according to|said|stated|reported)\b[^,.;]{0,60}/i;

export function journalisticBlock(facts: FactStatement[], attributed: AttributedStatement[], links: CitedSource[]): JournalisticBlock {
  return {
    facts: facts.slice(0, 5).map((f, i) => {
      const who = attributed.find((a) => a.quote === f.quote);
      const link = links.find((l) => f.quote.includes(l.ref));
      const inSentence = ATTRIBUTION.exec(f.quote);
      const source_in_text = who
        ? `${who.speaker}${who.role ? ` (${who.role})` : ""}${who.interested_source ? ", interested source" : ""}`
        : link
          ? link.ref
          : inSentence
            ? `attributed in the sentence ("${inSentence[0]}")`
            : null;
      return {
        id: `A${i + 1}`,
        quote: f.quote,
        kind: f.kind,
        source_in_text,
        check: "not_checked" as const,
        detail: source_in_text ? `The text attributes this to ${source_in_text}. Not checked against other sources in this version.` : "The text gives no source for this statement. Not checked against other sources in this version.",
      };
    }),
    not_run: NOT_RUN,
  };
}

/**
 * Step 4 router: a text with numeric crypto market claims, or a Solana token identified
 * in it, goes to the News block (CoinGecko). Any other text goes to the journalistic block.
 */
export function routeTopicBlock(marketClaims: number, tokensFound: number): "news" | "journalistic" {
  return marketClaims > 0 || tokensFound > 0 ? "news" : "journalistic";
}
