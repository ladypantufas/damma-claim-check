// Database of analyses (approved by the team 12/12/2026). Two drivers, same SQL:
// - Postgres on Neon (free plan) when DATABASE_URL is set: needed on Vercel, whose disk is not kept;
// - SQLite file (.data/damma.sqlite) otherwise, for local work and tests.
// What is stored (public records only, LGPD): reports, their claims and verdicts, the outlet
// (link domain) and the author handle as given. Never a score or judgment about a person.

import { mkdirSync } from "node:fs";
import path from "node:path";

export interface Db {
  kind: "sqlite" | "postgres";
  run(sql: string, params?: unknown[]): Promise<void>;
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs all statements in one transaction: either all are saved or none is. */
  batch(statements: [string, unknown[]][]): Promise<void>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS reports (
     report_id TEXT PRIMARY KEY,
     input_hash TEXT NOT NULL,
     created_at TEXT NOT NULL,
     published_at TEXT,
     outlet TEXT,
     author_handle TEXT,
     topic_block TEXT,
     sha256 TEXT NOT NULL,
     report_json TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS reports_input_hash ON reports (input_hash)`,
  `CREATE INDEX IF NOT EXISTS reports_outlet ON reports (outlet)`,
  `CREATE INDEX IF NOT EXISTS reports_author ON reports (author_handle)`,
  `CREATE TABLE IF NOT EXISTS claims (
     report_id TEXT NOT NULL,
     claim_id TEXT NOT NULL,
     metric TEXT NOT NULL,
     claimed_value DOUBLE PRECISION NOT NULL,
     verdict TEXT NOT NULL,
     evidence_strength TEXT,
     found_by_models INTEGER NOT NULL,
     edited_in_review INTEGER NOT NULL,
     token_id TEXT,
     PRIMARY KEY (report_id, claim_id)
   )`,
  // Step 5 (13/12/2026): the report hash on Solana devnet. Kept outside the report JSON, so
  // registering never changes the hash it registers.
  `CREATE TABLE IF NOT EXISTS registrations (
     report_id TEXT PRIMARY KEY,
     sha256 TEXT NOT NULL,
     cluster TEXT NOT NULL,
     signature TEXT NOT NULL,
     issuer TEXT NOT NULL,
     cosigner TEXT NOT NULL,
     memo TEXT NOT NULL,
     registered_at TEXT NOT NULL
   )`,
];

let dbPromise: Promise<Db> | null = null;

/** "?" placeholders work on both drivers: converted to $1, $2... for Postgres. */
function toPg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => {
    i += 1;
    return "$" + String(i);
  });
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  let db: Db;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    db = {
      kind: "postgres",
      run: async (q, p = []) => {
        await sql.query(toPg(q), p);
      },
      all: async <T,>(q: string, p: unknown[] = []) => (await sql.query(toPg(q), p)) as T[],
      batch: async (list) => {
        if (list.length) await sql.transaction(list.map(([q, p]) => sql.query(toPg(q), p)));
      },
    };
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    const file = process.env.SQLITE_PATH?.trim() || ".data/damma.sqlite";
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    const s = new DatabaseSync(file);
    db = {
      kind: "sqlite",
      run: async (q, p = []) => {
        s.prepare(q).run(...(p as never[]));
      },
      all: async <T,>(q: string, p: unknown[] = []) => s.prepare(q).all(...(p as never[])) as T[],
      batch: async (list) => {
        s.exec("BEGIN");
        try {
          for (const [q, p] of list) s.prepare(q).run(...(p as never[]));
          s.exec("COMMIT");
        } catch (e) {
          s.exec("ROLLBACK");
          throw e;
        }
      },
    };
  }
  for (const q of SCHEMA) await db.run(db.kind === "sqlite" ? q.replace("DOUBLE PRECISION", "REAL") : q);
  return db;
}

export function getDb(): Promise<Db> {
  dbPromise ??= open();
  return dbPromise;
}

/** For tests. */
export function resetDb() {
  dbPromise = null;
}
