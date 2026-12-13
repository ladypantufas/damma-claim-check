// Analyses database with SQLite in memory (no network).
process.env.SQLITE_PATH = ":memory:";
process.env.DATABASE_URL = "";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findReportByInput, inputHash, loadReport, outletOf, saveReport } from "../src/lib/report/store";
import { getDb } from "../src/lib/db";
import { trackRecord, trackRecordText } from "../src/lib/report/track-record";

const input = { text: "JUP  rose 12%", author_handle: "@X", published_at: "2026-12-11T00:00:00Z", article_url: "https://www.example.com/a" };
const claim = { id: "c1", quote: "JUP rose 12%", token_mention: "JUP", contract_address: null, metric: "price_change_pct" as const, claimed_value: 12, qualifier: "exact" as const, unit: "percent" as const, period: "24h", claim_time: null, found_by: ["A"] };

test("save, load, and reuse by input; outlet is the domain", async () => {
  const report = {
    report_id: "00000000-0000-4000-8000-000000000001", created_at: "2026-12-12T00:00:00Z", input,
    steps: { step5_cross_check: { claims: [{ ...claim, verdict: "confirmed", evidence_strength: "concludes", found_by_models: ["A", "B"], edited_in_review: false, token: null }] } },
  } as never;
  const h = inputHash(input, [claim]);
  assert.equal(h, inputHash({ ...input, text: "JUP rose 12%" }, [{ ...claim, id: "c9", found_by: [] }])); // spacing, ids and models do not matter
  assert.notEqual(h, inputHash(input, [{ ...claim, claimed_value: 13 }])); // a review edit is a new analysis
  await saveReport({ report, sha256: "abc" }, h);
  assert.equal((await loadReport("00000000-0000-4000-8000-000000000001"))?.sha256, "abc");
  assert.equal((await findReportByInput(h))?.sha256, "abc");
  const db = await getDb();
  const rows = await db.all<{ outlet: string; verdict: string }>("SELECT r.outlet, c.verdict FROM reports r JOIN claims c USING (report_id)");
  assert.deepEqual(rows.map((r) => ({ ...r })), [{ outlet: "example.com", verdict: "confirmed" }]);
  assert.equal(outletOf("not a url"), null);
});

test("track record counts earlier reports per outlet and author, excluding the current one", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const outlet = await trackRecord("outlet", "example.com", "00000000-0000-4000-8000-000000000099");
  assert.equal(outlet.earlier_reports, 1);
  assert.equal(outlet.claims_checked, 1);
  assert.deepEqual({ ...outlet.verdicts }, { confirmed: 1 });
  assert.match(trackRecordText(outlet), /1 confirmed.*not a rating/);
  const self = await trackRecord("author", "@X", id); // the report itself does not count
  assert.equal(self.earlier_reports, 0);
  assert.match(trackRecordText(self), /^No earlier reports/);
});

test("batch is all or nothing: a failing statement saves none of the batch", async () => {
  const db = await getDb();
  const sql = "INSERT INTO claims (report_id, claim_id, metric, claimed_value, verdict, evidence_strength, found_by_models, edited_in_review, token_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
  const row = ["batch-test", "c1", "price", 1, "confirmed", null, 0, 0, null];
  await assert.rejects(db.batch([[sql, row], [sql, row]])); // same primary key twice
  assert.equal((await db.all("SELECT * FROM claims WHERE report_id = ?", ["batch-test"])).length, 0);
});
