// SYNTHETIC cases for P3 of the failure log (13/12/2026): old text and rules no longer in force (F05, F06).
import { test } from "node:test";
import assert from "node:assert/strict";
import { legalValidity } from "../src/lib/provenance/legal-status";
import { citedLegalSources } from "../src/lib/provenance/sources";
import { reportWarnings, TEXT_AGE_WARNING_DAYS } from "../src/lib/report/build";

test("F05: a rule checked by hand as no longer in force carries its source and date", () => {
  for (const ref of ["Medida Provisória nº 1.303", "Medida Provisoria 1303", "Medida Provisória nº 1.303/2025"]) {
    const v = legalValidity(ref);
    assert.equal(v.status, "no_longer_in_force", ref);
    assert.match(v.source_url ?? "", /^https:\/\/www\.congressonacional\.leg\.br\//);
    assert.equal(v.checked_at, "2026-12-13");
  }
  assert.equal(legalValidity("Medida Provisória nº 1.3030").status, "not_checked");
  assert.equal(legalValidity("Lei nº 14.754/2023").status, "not_checked");
  const s = citedLegalSources("Texto cita a Lei nº 9.999/2020 e a Medida Provisória nº 1.303.");
  assert.deepEqual(s.map((x) => x.validity?.status), ["not_checked", "no_longer_in_force"]);
});

test("F06 and F05: warnings for an old text, a rule no longer in force and rules not checked", () => {
  const sources = citedLegalSources("A Medida Provisória nº 1.303 e o Decreto nº 1.234 mudam o imposto.");
  const w = reportWarnings("2025-06-12T18:41:37Z", "2026-12-13T03:00:00Z", sources);
  assert.deepEqual(w.map((x) => x.code), ["text_older_than_threshold", "cited_rule_no_longer_in_force", "cited_rules_validity_not_checked"]);
  assert.match(w[0].detail, /548 days/);
  assert.equal(w[1].ref, "Medida Provisória nº 1.303");
  assert.match(w[2].detail, /^1 law/);
});

test("no warning for a recent text without cited rules, or without a publication date", () => {
  assert.deepEqual(reportWarnings("2026-12-12T13:38:00Z", "2026-12-13T03:00:00Z", []), []);
  assert.deepEqual(reportWarnings(null, "2026-12-13T03:00:00Z", []), []);
  const edge = new Date(Date.parse("2026-12-13T00:00:00Z") - TEXT_AGE_WARNING_DAYS * 86_400_000).toISOString();
  assert.deepEqual(reportWarnings(edge, "2026-12-13T00:00:00Z", []), []); // exactly the threshold: no warning
});
