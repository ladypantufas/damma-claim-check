// Step 4, combined blocks (approved by the team 12/12/2026). The three thematic blocks run
// together in one analysis and complement each other, instead of a router picking one:
// - journalistic: always (general factual statements and the source the text gives);
// - news: when the text has crypto market numbers or a Solana token (CoinGecko cross-check);
// - br_market: when the text has B3 stock, Ibovespa or Selic numbers (brapi.dev, Banco Central);
// - reputational: when there is an outlet (link domain) or an author handle (plain counter);
// - compliance (14/12/2026): always; the author layer of step 2 read together (AU1, AU4, AU5,
//   interested sources, promotional language). Not switched by REPORT_BLOCKS: step 2 is mandatory.
// Each block can be switched off per analysis (input.blocks) or by default (REPORT_BLOCKS env).
// No extra LLM call: market numbers come from the extraction, general facts from the
// statements call that step 3 already makes.

import type { TrackRecord } from "./track-record";
import { trackRecordText } from "./track-record";

export const BLOCK_NAMES = ["news", "br_market", "journalistic", "reputational", "compliance"] as const;
/** Blocks REPORT_BLOCKS can switch; compliance is always on unless one analysis turns it off. */
const ENV_BLOCKS = ["news", "br_market", "journalistic", "reputational"] as const;
export type BlockName = (typeof BLOCK_NAMES)[number];
/** false = off; true or missing = on when the text gives what the block needs. */
export type BlockConfig = Partial<Record<BlockName, boolean>>;

export interface BlockPlan {
  run: boolean;
  reason: string;
}

/** Default from REPORT_BLOCKS, e.g. "news,journalistic" (missing names are off). Unset: all on. */
export function defaultBlocks(env = process.env.REPORT_BLOCKS): BlockConfig {
  if (!env) return {};
  const on = new Set(env.split(",").map((s) => s.trim().toLowerCase()));
  return Object.fromEntries(ENV_BLOCKS.map((b) => [b, on.has(b)]));
}

export function planBlocks(
  cfg: BlockConfig,
  facts: { marketClaims: number; tokens: number; outlet: string | null; author: string | null; brClaims?: number },
): Record<BlockName, BlockPlan> {
  const off = (b: BlockName) => cfg[b] === false;
  return {
    journalistic: off("journalistic") ? { run: false, reason: "switched off for this analysis" } : { run: true, reason: "always runs" },
    news: off("news")
      ? { run: false, reason: "switched off for this analysis" }
      : facts.marketClaims > 0 || facts.tokens > 0
        ? { run: true, reason: "the text has crypto market numbers or a Solana token" }
        : { run: false, reason: "no crypto market numbers or Solana token in the text" },
    br_market: off("br_market")
      ? { run: false, reason: "switched off for this analysis" }
      : (facts.brClaims ?? 0) > 0
        ? { run: true, reason: "the text has B3 stock, Ibovespa, Selic or minimum wage numbers" }
        : { run: false, reason: "no B3 stock, Ibovespa, Selic or minimum wage numbers in the text" },
    reputational: off("reputational")
      ? { run: false, reason: "switched off for this analysis" }
      : facts.outlet || facts.author
        ? { run: true, reason: "the analysis has an outlet or an author handle" }
        : { run: false, reason: "no link or author handle given" },
    compliance: off("compliance") ? { run: false, reason: "switched off for this analysis" } : { run: true, reason: "always runs (sources and authors, step 2)" },
  };
}

/** Label of the blocks that ran, kept in the database (e.g. "news+journalistic"). */
export const blocksLabel = (plan: Record<BlockName, BlockPlan>) => BLOCK_NAMES.filter((b) => plan[b].run).join("+") || "none";

export interface ReputationalBlock {
  as_of: string;
  records: TrackRecord[];
  verdict: string;
  note: string;
}

export function reputationalBlock(records: TrackRecord[], asOf: string): ReputationalBlock {
  return {
    as_of: asOf,
    records,
    verdict: records.map(trackRecordText).join(" "),
    note: "Counts of earlier reports in this database at the time of this report. It is not a rating of any outlet or person.",
  };
}

/** One line per block that ran, then how they fit together. Describes what was checked, never people. */
export function synthesis(
  plan: Record<BlockName, BlockPlan>,
  r: {
    news?: { checked: number; confirmed: number; not_confirmed: number };
    journalistic?: { facts: number; with_source: number; market_numbers_not_checked?: number; summary?: { supported: number; refuted: number; insufficient_evidence: number; conflicting_evidence_or_cherry_picking: number } };
    br_market?: { checked: number; confirmed: number; inaccurate: number; differs: number; not_checked?: number };
    reputational?: { earlier_reports: number };
    compliance?: { interested: number; promotional: number; recommendations: number; conflict: string };
    coverage?: { sentence: string } | null;
  },
): { lines: string[]; how_they_complement: string } {
  const lines: string[] = [];
  if (r.coverage) lines.push(`Coverage: ${r.coverage.sentence}`);
  if (plan.news.run && r.news)
    lines.push(`News block: ${r.news.checked} market claim(s) cross-checked with CoinGecko, ${r.news.confirmed} confirmed, ${r.news.not_confirmed} not confirmed or inconclusive.`);
  if (plan.br_market?.run && r.br_market)
    lines.push(`Brazilian market block: ${r.br_market.checked} number(s) on B3 stocks, Ibovespa or Selic checked against brapi.dev and Banco Central data, ${r.br_market.confirmed} confirmed, ${r.br_market.inaccurate} inaccurate, ${r.br_market.differs} differ from the source the text cites, the rest inconclusive.${r.br_market.not_checked ? ` ${r.br_market.not_checked} more number(s) were not checked (limit of assets per report on the free data plan).` : ""}`);
  if (plan.journalistic.run && r.journalistic) {
    const v = r.journalistic.summary;
    const verdicts = v
      ? ` Verdicts: ${v.supported} supported, ${v.refuted} refuted, ${v.conflicting_evidence_or_cherry_picking} conflicting, ${v.insufficient_evidence} with insufficient evidence (only official records are searched in this version).`
      : " None checked against other sources in this version.";
    lines.push(`Journalistic block: ${r.journalistic.facts} factual statement(s), ${r.journalistic.with_source} with a source given in the text.${verdicts}${r.journalistic.market_numbers_not_checked ? ` ${r.journalistic.market_numbers_not_checked} of them have a market number that no data block checked.` : ""}`);
  }
  if (plan.reputational.run && r.reputational)
    lines.push(`Reputational block: ${r.reputational.earlier_reports} earlier report(s) from the same outlet or author in this database.`);
  if (plan.compliance?.run && r.compliance) {
    const c = r.compliance;
    const conflict = c.conflict === "declared" ? "declared" : c.conflict === "not_declared" ? "not declared" : "not applicable";
    lines.push(`Compliance block: conflict of interest ${conflict}; ${c.interested} quote(s) from interested sources; ${c.promotional} sentence(s) with promotional, urgency or guarantee language; ${c.recommendations} buy or sell recommendation(s) (author registration not checked). Context, not a verdict.`);
  }
  const parts: string[] = [];
  if (plan.news.run) parts.push("market numbers are checked against data");
  if (plan.br_market?.run) parts.push("Brazilian market numbers are checked against brapi.dev and Banco Central data");
  if (plan.journalistic.run) parts.push("the other facts show where the text says they come from");
  if (plan.reputational.run) parts.push("the history shows how earlier texts from the same outlet or author were checked");
  if (plan.compliance?.run) parts.push("compliance shows who has an interest in what is said and how the text tries to persuade");
  const how = parts.length
    ? `Read together: ${parts.join("; ")}. Each block has its own result; one does not change another.`
    : "No thematic block ran for this analysis.";
  return { lines, how_they_complement: how };
}
