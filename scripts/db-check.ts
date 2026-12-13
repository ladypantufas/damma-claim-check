// Checks the analyses database: `npm run db:check`.
// Connects (Neon Postgres if DATABASE_URL is set, otherwise local SQLite), creates the
// tables if missing, writes and reads one test row in a transaction, then deletes it.
// Prints only the driver and the server name: never the connection string or password.

import { existsSync } from "node:fs";
import { getDb } from "../src/lib/db";

// Same file Next.js reads locally (git-ignored). In the cloud the variable comes from the environment.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

const ID = "db-check-00000000";

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  let where = process.env.SQLITE_PATH?.trim() || ".data/damma.sqlite";
  if (url) {
    try {
      where = new URL(url).hostname;
    } catch {
      throw new Error("DATABASE_URL is set but is not a valid postgresql:// address.");
    }
  }
  const db = await getDb();
  await db.run("DELETE FROM claims WHERE report_id = ?", [ID]);
  await db.batch([
    ["INSERT INTO claims (report_id, claim_id, metric, claimed_value, verdict, evidence_strength, found_by_models, edited_in_review, token_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [ID, "c1", "price", 1.5, "confirmed", null, 0, 0, null]],
  ]);
  const rows = await db.all<{ claimed_value: number | string }>("SELECT claimed_value FROM claims WHERE report_id = ?", [ID]);
  await db.run("DELETE FROM claims WHERE report_id = ?", [ID]);
  if (rows.length !== 1 || Number(rows[0].claimed_value) !== 1.5) throw new Error("Test row was not read back.");
  const [{ n }] = await db.all<{ n: number | string }>("SELECT COUNT(*) AS n FROM reports");
  console.log(`ok: ${db.kind} at ${where}. Tables ready, test row written and read. Reports stored: ${n}.`);
}

main().catch((e) => {
  // Error messages from the driver can include the host but not the password.
  console.error("database check failed:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
