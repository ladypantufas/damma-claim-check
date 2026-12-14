// Item 5 (approved by the team 12/12/2026): track record as a plain counter, per outlet
// (link domain) or author handle, from earlier reports in this database. It is a count of
// public records, never a score or a judgment about a person (LGPD). Computed when the
// report is shown, so it is not part of the hashed report.

import { getDb } from "../db";
import { tr, type ReportLang } from "../lang";

export interface TrackRecord {
  kind: "outlet" | "author";
  value: string;
  earlier_reports: number;
  claims_checked: number;
  verdicts: Record<string, number>;
}

export async function trackRecord(kind: "outlet" | "author", value: string, excludeReportId: string): Promise<TrackRecord> {
  const db = await getDb();
  const col = kind === "outlet" ? "outlet" : "author_handle"; // fixed column names, never user input
  const [{ n }] = await db.all<{ n: number | string }>(`SELECT COUNT(*) AS n FROM reports WHERE LOWER(${col}) = LOWER(?) AND report_id <> ?`, [value, excludeReportId]);
  const rows = await db.all<{ verdict: string; n: number | string }>(
    `SELECT c.verdict AS verdict, COUNT(*) AS n FROM claims c JOIN reports r ON r.report_id = c.report_id
     WHERE LOWER(r.${col}) = LOWER(?) AND r.report_id <> ? GROUP BY c.verdict`,
    [value, excludeReportId],
  );
  const verdicts = Object.fromEntries(rows.map((x) => [x.verdict, Number(x.n)]));
  return { kind, value, earlier_reports: Number(n), claims_checked: rows.reduce((a, x) => a + Number(x.n), 0), verdicts };
}

export function trackRecordText(t: TrackRecord, lang: ReportLang = "en"): string {
  const who = t.kind === "outlet" ? tr(lang, `the outlet ${t.value}`, `do veículo ${t.value}`) : tr(lang, `the author ${t.value}`, `do autor ${t.value}`);
  if (t.earlier_reports === 0) return tr(lang, `No earlier reports from ${who} in this database.`, `Nenhum laudo anterior ${who} nesta base.`);
  const parts = Object.entries(t.verdicts).sort((a, b) => b[1] - a[1]).map(([v, n]) => `${n} ${v.replaceAll("_", " ")}`);
  const list = parts.length ? ` (${parts.join(", ")})` : "";
  return tr(
    lang,
    `Earlier reports from ${who}: ${t.earlier_reports}, with ${t.claims_checked} claim(s) checked${list}. This is a count, not a rating.`,
    `Laudos anteriores ${who}: ${t.earlier_reports}, com ${t.claims_checked} afirmação(ões) checada(s)${list}. É uma contagem, não uma nota.`,
  );
}
