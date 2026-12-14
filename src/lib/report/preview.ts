// Preview of the blocks on the review screen (14/12/2026): rules only, no extra model call.

import { findBrClaims } from "../market-br/check";
import { promoPhrases } from "../post/parse";
import { recommendationsIn } from "../compliance/block";
import { checkConflictOfInterest } from "../provenance/disclosures";

/** What the report will read besides the crypto claims. Counts only; the report has the details. */
export function blocksPreview(text: string) {
  const br = findBrClaims(text);
  return {
    br_numbers: br.map((c) => ({ quote: c.quote, metric: c.metric })),
    compliance: {
      promotional: promoPhrases(text).length,
      recommendations: recommendationsIn(text).length,
      conflict_of_interest: checkConflictOfInterest(text, true).status,
    },
  };
}
