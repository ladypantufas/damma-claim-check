// Step 4, journalistic block, lean version (approved by the team 12/12/2026), ported
// from the November 2026 methodology: CF1 lists up to 5 verifiable factual statements;
// for each, the report says which source the text itself gives (a person or organization
// quoted, or a link). CF2 to CF4 (published fact-checks, evidence, verdict) need a web
// search and are "not checked in this version". Never "false": only what was or was not checked.

import type { AttributedStatement, FactStatement } from "../provenance/statements";
import type { CitedSource } from "../provenance/sources";
import { findAttribution } from "../text/attribution";

export interface JournalisticFact {
  id: string;
  quote: string;
  kind: FactStatement["kind"];
  source_in_text: string | null;
  check: "not_checked";
  detail: string;
  /**
   * The sentence has a market number (price, % change, index points) that no data block checked,
   * for example a price on a past weekday the News block cannot place (F19, CoinDesk 13/12/2026).
   * Shown so the reader does not take it as checked.
   */
  market_number_not_checked: boolean;
}

const NUMBER = /(?:US\$|R\$|\$)\s?\d|\d[\d.,]*\s?%|\d[\d.,]*\s*(?:pontos|points)(?![\p{L}])/iu;
const MARKET_WORD = /(?<![\p{L}])(?:bitcoin|btc|ether|ethereum|solana|cripto\w*|crypto\w*|tokens?|ibovespa|[ií]ndice|index|a[cç][oõ]es|a[cç][aã]o|pap[eé]is|papel|bolsa|d[oó]lar|cota[cç][aã]o|cota[cç][oõ]es|etfs?|pre[cç]o-alvo|shares|stocks?|CD20)(?![\p{L}])/iu;
const TAX_WORD = /(?<![\p{L}])(?:al[ií]quota|impostos?|tributa\w*|tax(?:es)?|IR|IRPF|IRRF)(?![\p{L}])/iu;

/** A market number in a general fact: a price, % or points next to a market word, and not a tax rate. */
export const hasMarketNumber = (q: string) => NUMBER.test(q) && MARKET_WORD.test(q) && !TAX_WORD.test(q);

export interface JournalisticBlock {
  facts: JournalisticFact[];
  not_run: { rule: string; name: string; reason: string }[];
}

const NOT_RUN = [
  { rule: "CF2", name: "Published fact-checks", reason: "Needs a search in fact-checking agencies; not in this version." },
  { rule: "CF3", name: "Evidence", reason: "Needs a web search for sources; not in this version." },
  { rule: "CF4", name: "Verdict", reason: "Depends on CF3; not in this version." },
];


export function journalisticBlock(facts: FactStatement[], attributed: AttributedStatement[], links: CitedSource[]): JournalisticBlock {
  return {
    facts: facts.slice(0, 5).map((f, i) => {
      const who = attributed.find((a) => a.quote === f.quote);
      const link = links.find((l) => f.quote.includes(l.ref));
      // Attribution words written in the sentence itself; we only point to them, we never name who.
      const inSentence = findAttribution(f.quote);
      const source_in_text = who
        ? `${who.speaker}${who.role ? ` (${who.role})` : ""}${who.interested_source ? ", interested source" : ""}`
        : link
          ? link.ref
          : inSentence
            ? `attributed in the sentence ("${inSentence}")`
            : null;
      const market = hasMarketNumber(f.quote);
      const base = source_in_text ? `The text attributes this to ${source_in_text}. Not checked against other sources in this version.` : "The text gives no source for this statement. Not checked against other sources in this version.";
      return {
        id: `A${i + 1}`,
        quote: f.quote,
        kind: f.kind,
        source_in_text,
        check: "not_checked" as const,
        detail: market ? `${base} It has a market number that no data block checked in this version.` : base,
        market_number_not_checked: market,
      };
    }),
    not_run: NOT_RUN,
  };
}
