// Re-validate claims after the person's review step: each quote must still be
// in the original text. A contract address added by the person is kept when it
// is a valid Solana address, even if it is not written in the text.

import { validateClaims, type Claim, type RejectedClaim } from "./schema";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const MAX_REVIEWED_CLAIMS = 20;

export function revalidateReviewed(items: unknown[], text: string): { claims: Claim[]; rejected: RejectedClaim[]; moved: string[] } {
  const claims: Claim[] = [];
  const rejected: RejectedClaim[] = [];
  const moved: string[] = [];
  for (const item of items.slice(0, MAX_REVIEWED_CLAIMS)) {
    const r = validateClaims({ claims: [item] }, text);
    rejected.push(...r.rejected);
    for (const n of r.not_checkable ?? []) moved.push(n.quote); // e.g. edited into a derivatives claim
    if (!r.claims[0]) continue;
    const added = (item as { contract_address?: unknown })?.contract_address;
    const contract = typeof added === "string" && SOLANA_ADDRESS.test(added.trim()) ? added.trim() : r.claims[0].contract_address;
    claims.push({ ...r.claims[0], id: `c${claims.length + 1}`, contract_address: contract });
  }
  return { claims, rejected, moved };
}

/**
 * What the person changed in the review step, compared with the model's claim with
 * the same quote. Adding a missing contract address is recorded apart: it identifies
 * the token and does not change what the text says.
 */
export function reviewChanges(c: Claim, extracted: Claim[]): { edited: boolean; address_added: boolean; found_by: string[] } {
  // Several claims can share one quote ("up 17.5% to $0.2383, 23% in 7 days"): look for an identical one.
  const same = (o: Claim) =>
    o.quote === c.quote &&
    o.metric === c.metric &&
    o.claimed_value === c.claimed_value &&
    (o.qualifier ?? "exact") === (c.qualifier ?? "exact") &&
    (o.period ?? null) === (c.period ?? null) &&
    (o.token_mention ?? null) === (c.token_mention ?? null) &&
    (!o.contract_address || o.contract_address === c.contract_address);
  const o = extracted.find(same);
  if (!o) return { edited: true, address_added: false, found_by: [] };
  return { edited: false, address_added: !o.contract_address && !!c.contract_address, found_by: o.found_by ?? [] };
}
