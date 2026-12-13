// Is a law or regulation cited in the text still in force? (P3 of the failure log, F05:
// Money Times, 13/12/2026, cited MP 1.303/2025 as a primary source with no warning that it
// had lost effect.) This version has no automatic lookup of official records: each cited rule
// is "not_checked" unless it is in the short list below, where every entry was checked by hand
// in a primary source, with the date of that check. Nothing here is inferred by a model.

export type ValidityStatus = "in_force" | "no_longer_in_force" | "not_checked";
export interface Validity {
  status: ValidityStatus;
  detail: string;
  source_url?: string;
  checked_at?: string;
}

interface KnownRule {
  /** Matches the reference as written in the text (accents and "nº" vary). */
  match: RegExp;
  status: Exclude<ValidityStatus, "not_checked">;
  detail: string;
  source_url: string;
  checked_at: string;
}

const KNOWN: KnownRule[] = [
  {
    match: /^Medida Provis[óo]ria\s+(?:n[º°o.]\s*)?1\.?303(?:\/2025)?$/i,
    status: "no_longer_in_force",
    detail:
      "Medida Provisória 1.303/2025 lost effect on 8 October 2025, without a vote in Congress (Federal Constitution, art. 62, paragraphs 7 and 11). Status on the Congress page: \"sem eficácia\". Relations formed while it was in force stay under it (art. 62, paragraph 11).",
    source_url: "https://www.congressonacional.leg.br/materias/medidas-provisorias/-/mpv/169059",
    checked_at: "2026-12-13",
  },
];

export const NOT_CHECKED_DETAIL = "Whether this law or regulation is still in force was not checked in this version.";

export function legalValidity(ref: string): Validity {
  const norm = ref.replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  const k = KNOWN.find((r) => r.match.test(norm));
  if (!k) return { status: "not_checked", detail: NOT_CHECKED_DETAIL };
  return { status: k.status, detail: k.detail, source_url: k.source_url, checked_at: k.checked_at };
}
