// R1 (13/12/2026): a stored report is reused only when it was built by the same code and is not
// degraded. SQLite in memory, no network, no model calls.
process.env.SQLITE_PATH = ":memory:";
process.env.DATABASE_URL = "";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canonicalJson } from "../src/lib/report/canonical";
import { normalizeText } from "../src/lib/claims/cache";
import { findReportByInput, inputHash, isDegraded, saveReport } from "../src/lib/report/store";

const input = { text: "Money Times text", author_handle: null, published_at: "2025-06-12T18:41:37Z", article_url: "https://www.moneytimes.com.br/x" };
const step = (status: string, model: string | null) => ({ status, detail: "", model });
const report = (id: string, created: string, s3: ReturnType<typeof step>) =>
  ({
    report_id: id, created_at: created, input,
    steps: { step2_alterations: { out_of_context: step("checked", "m") }, step3_sources_and_authors: { people_and_organizations_quoted: s3 }, step5_cross_check: { claims: [] } },
  }) as never;

test("the hash of older code (no versions) never matches the current hash", () => {
  const old = createHash("sha256").update(canonicalJson({ ...input, text: normalizeText(input.text), claims: [] })).digest("hex");
  assert.notEqual(inputHash(input, []), old);
  assert.equal(inputHash(input, []), inputHash({ ...input }, [])); // still stable for the same input
});

test("a degraded report (model tried and failed) is not reused; a skipped step is not degraded", async () => {
  assert.equal(isDegraded(report("a", "x", step("not_checked", "groq:openai/gpt-oss-120b"))), true); // daily quota
  assert.equal(isDegraded(report("a", "x", step("not_checked", null))), false); // empty text, no model tried
  assert.equal(isDegraded(report("a", "x", step("checked", "m"))), false);

  const h = inputHash(input, []);
  await saveReport({ report: report("00000000-0000-4000-8000-000000000001", "2026-12-13T03:00:00Z", step("checked", "m")), sha256: "good" }, h);
  await saveReport({ report: report("00000000-0000-4000-8000-000000000002", "2026-12-13T04:00:00Z", step("not_checked", "m")), sha256: "quota" }, h);
  assert.equal((await findReportByInput(h))?.sha256, "good"); // newest is degraded, so the full one is served
});

test("only degraded reports stored: nothing is reused, a new analysis runs", async () => {
  const other = { ...input, text: "another text" };
  const h = inputHash(other, []);
  await saveReport({ report: report("00000000-0000-4000-8000-000000000003", "2026-12-13T05:00:00Z", step("not_checked", "m")), sha256: "q" }, h);
  assert.equal(await findReportByInput(h), null);
});
