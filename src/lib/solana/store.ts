// Registrations of reports on Solana (table "registrations") and the stored hash of any
// report (article or post), read from the reports table.

import { getDb } from "../db";

export interface Registration {
  report_id: string;
  sha256: string;
  cluster: string;
  signature: string;
  issuer: string;
  cosigner: string;
  memo: string;
  registered_at: string;
}

export async function storedHash(reportId: string): Promise<string | null> {
  const db = await getDb();
  const rows = await db.all<{ sha256: string }>("SELECT sha256 FROM reports WHERE report_id = ?", [reportId]);
  return rows[0]?.sha256 ?? null;
}

export async function loadRegistration(reportId: string): Promise<Registration | null> {
  const db = await getDb();
  const rows = await db.all<Registration>("SELECT * FROM registrations WHERE report_id = ?", [reportId]);
  return rows[0] ?? null;
}

export async function saveRegistration(r: Registration): Promise<void> {
  const db = await getDb();
  await db.run(
    "INSERT INTO registrations (report_id, sha256, cluster, signature, issuer, cosigner, memo, registered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [r.report_id, r.sha256, r.cluster, r.signature, r.issuer, r.cosigner, r.memo, r.registered_at],
  );
}
