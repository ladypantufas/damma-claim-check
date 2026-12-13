// Post reports go in the same reports table as article reports (topic_block "post"), so
// they get an id, a stored SHA-256 and, later, the Solana registration like every report.

import { getDb } from "../db";
import type { PostReport } from "./check";

export const POST_TOPIC_BLOCK = "post";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isPostReport = (r: unknown): r is PostReport =>
  typeof (r as PostReport)?.version === "string" && (r as PostReport).version.startsWith("damma-postcheck");

export async function savePostReport(r: PostReport): Promise<void> {
  const db = await getDb();
  await db.run(
    "INSERT INTO reports (report_id, input_hash, created_at, published_at, outlet, author_handle, topic_block, sha256, report_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [r.report_id, r.sha256, r.created_at, null, null, r.author_handle?.toLowerCase() ?? null, POST_TOPIC_BLOCK, r.sha256, JSON.stringify(r)],
  );
}

export async function loadPostReport(id: string): Promise<PostReport | null> {
  if (!UUID.test(id)) return null;
  const db = await getDb();
  const rows = await db.all<{ report_json: string }>("SELECT report_json FROM reports WHERE report_id = ? AND topic_block = ?", [id, POST_TOPIC_BLOCK]);
  return rows[0] ? (JSON.parse(rows[0].report_json) as PostReport) : null;
}
