// Report storage in the analyses database (lib/db). The same input (text, time,
// author, link and reviewed claims) returns the stored report instead of spending
// model quota again. Old reports saved as files (.cache/reports) are still read.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { normalizeText, RULES_VERSION } from "../claims/cache";
import { PROMPT_VERSION } from "../claims/gemini";
import type { Claim } from "../claims/schema";
import { getDb } from "../db";
import { REPORT_VERSION, type ReportInput, type StoredReport } from "./build";
import { canonicalJson, sha256Hex } from "./canonical";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isReportId = (id: string) => UUID.test(id);

/** Link domain without "www.", or null. Public information about the outlet, not a person. */
export function outletOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Version of the code that builds a report (steps 1 to 6). It goes into the input hash, so a report
 * saved by older code is never served again for the same text (R1, 13/12/2026: the 9 reports in the
 * database predate fixes P1 to P4). Change this value whenever any step changes what a report says.
 * Old reports stay in the database and still open by their link.
 */
export const REPORT_LOGIC_VERSION = "2026-12-13-comments"; // short comments: predictions get CoinGecko price now + source cited

export function inputHash(input: ReportInput, reviewed: Claim[]): string {
  const claims = reviewed.map((c) => {
    const rest: Partial<Claim> = { ...c };
    delete rest.id;
    delete rest.found_by;
    return rest;
  });
  const versions = { report: REPORT_VERSION, logic: REPORT_LOGIC_VERSION, rules: RULES_VERSION, prompt: PROMPT_VERSION };
  return sha256Hex(canonicalJson({ ...input, text: normalizeText(input.text), claims, versions }));
}

/**
 * A report where a model call was tried and failed (daily quota, rate limit, HTTP error) is
 * degraded: it is kept, but not reused for the same input, so the next run can do the full
 * analysis (13/12/2026: 5 of 9 stored reports had step 3 empty because of the daily quota).
 * Steps skipped on purpose (empty or short text) have no model and are not degraded.
 */
export function isDegraded(report: StoredReport["report"]): boolean {
  const s = report.steps as unknown as Record<string, Record<string, unknown> | undefined>;
  const parts = [
    s.step2_alterations?.out_of_context,
    s.step3_sources_and_authors?.people_and_organizations_quoted,
  ] as ({ status?: string; model?: string | null } | undefined)[];
  return parts.some((p) => p?.status === "not_checked" && !!p.model);
}

export async function findReportByInput(hash: string): Promise<StoredReport | null> {
  const db = await getDb();
  const rows = await db.all<{ report_json: string; sha256: string }>(
    "SELECT report_json, sha256 FROM reports WHERE input_hash = ? ORDER BY created_at DESC LIMIT 5",
    [hash],
  );
  for (const row of rows) {
    const report = JSON.parse(row.report_json);
    if (!isDegraded(report)) return { report, sha256: row.sha256 };
  }
  return null;
}

export async function saveReport(r: StoredReport, hash: string, topicBlock = "news"): Promise<void> {
  const db = await getDb();
  const rep = r.report;
  const CLAIM_SQL =
    "INSERT INTO claims (report_id, claim_id, metric, claimed_value, verdict, evidence_strength, found_by_models, edited_in_review, token_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
  const statements: [string, unknown[]][] = [
    [
      "INSERT INTO reports (report_id, input_hash, created_at, published_at, outlet, author_handle, topic_block, sha256, report_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [rep.report_id, hash, rep.created_at, rep.input.published_at, outletOf(rep.input.article_url), rep.input.author_handle?.toLowerCase() ?? null, topicBlock, r.sha256, JSON.stringify(rep)],
    ],
  ];
  for (const c of rep.steps.step5_cross_check.claims) {
    statements.push([CLAIM_SQL, [rep.report_id, c.id, c.metric, c.claimed_value, c.verdict, c.evidence_strength, c.found_by_models?.length ?? 0, c.edited_in_review ? 1 : 0, c.token?.coingecko_id ?? c.contract_address ?? null]]);
  }
  // Brazilian market numbers count in the track record too (approved 12/12/2026). Found by rules, so 0 models.
  for (const [i, c] of (rep.steps.step4_br_market_block?.claims ?? []).entries()) {
    statements.push([CLAIM_SQL, [rep.report_id, `br${i + 1}`, c.metric, c.claimed_value, c.verdict, c.evidence_strength, 0, 0, c.asset]]);
  }
  // DeFi protocol numbers (DefiLlama, 14/12/2026) count in the track record too. Found by rules, so 0 models.
  const defi = (rep.steps as { step4_defi_block?: { claims: { metric: string; claimed_value: number; verdict: string; evidence_strength: string; protocol: { slug: string } }[] } }).step4_defi_block?.claims ?? [];
  for (const [i, c] of defi.entries()) {
    statements.push([CLAIM_SQL, [rep.report_id, `df${i + 1}`, c.metric, c.claimed_value, c.verdict, c.evidence_strength, 0, 0, c.protocol.slug]]);
  }
  // One transaction (13/12/2026): a failure halfway never leaves a report without its claims.
  await db.batch(statements);
}

export async function loadReport(id: string): Promise<StoredReport | null> {
  if (!isReportId(id)) return null;
  const db = await getDb();
  const rows = await db.all<{ report_json: string; sha256: string }>("SELECT report_json, sha256 FROM reports WHERE report_id = ?", [id]);
  if (rows[0]) return { report: JSON.parse(rows[0].report_json), sha256: rows[0].sha256 };
  try {
    const dir = process.env.REPORT_DIR?.trim() || ".cache/reports"; // reports saved before the database
    return JSON.parse(await readFile(path.join(dir, `${id}.json`), "utf8")) as StoredReport;
  } catch {
    return null;
  }
}
