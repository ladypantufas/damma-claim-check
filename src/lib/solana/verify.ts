// Independent check of a registered report (step 5 of the DAMMA method).
// Reads the transaction straight from Solana devnet, takes the hash out of the SPL Memo,
// recomputes the SHA-256 of the report's canonical JSON and compares. No Node.js imports:
// the page /verify runs it in the browser, without going through DAMMA's server, and
// scripts/verify.ts runs it in a terminal.

import { clusterApiUrl, Connection, type ParsedInstruction, type ParsedTransactionWithMeta, type PartiallyDecodedInstruction } from "@solana/web3.js";
import { canonicalJson } from "../report/canonical-json";
import { CLUSTER, MEMO_PROGRAM_ID } from "./register";

const MEMO = /^DAMMA claimcheck v1 ([0-9a-f]{64})$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export const isSignature = (s: string) => SIGNATURE.test(s);

/** The report hash in a DAMMA memo, or null when the text is not one. */
export function parseMemo(text: string | null | undefined): string | null {
  return text?.trim().match(MEMO)?.[1] ?? null;
}

/**
 * The part of a report its hash covers. Article reports: the whole "report" object. Post reports
 * (version "damma-postcheck..."): the body without its own top-level "sha256" (src/lib/post/check.ts).
 */
export function hashedBody(report: unknown): unknown {
  const r = report as { version?: unknown; sha256?: unknown } | null;
  if (r && typeof r === "object" && typeof r.version === "string" && r.version.startsWith("damma-postcheck") && "sha256" in r) {
    const rest: Record<string, unknown> = { ...r };
    delete rest.sha256;
    return rest;
  }
  return report;
}

/** SHA-256 (hex) of the canonical JSON of a report, with Web Crypto (browser and Node 20+). */
export async function reportHash(report: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(hashedBody(report)));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface OnChain {
  signature: string;
  found: boolean;
  failed: boolean; // the transaction is on chain but its execution failed
  slot: number | null;
  block_time: string | null; // ISO, from the cluster's block time
  fee_payer: string | null;
  signers: string[];
  memo: string | null;
  sha256: string | null;
}

const isParsed = (ix: ParsedInstruction | PartiallyDecodedInstruction): ix is ParsedInstruction => "parsed" in ix;

/** Reads what the transaction carries, from a parsed transaction (or null when not found). */
export function fromParsedTx(signature: string, tx: ParsedTransactionWithMeta | null): OnChain {
  if (!tx) return { signature, found: false, failed: false, slot: null, block_time: null, fee_payer: null, signers: [], memo: null, sha256: null };
  const keys = tx.transaction.message.accountKeys;
  const memos = tx.transaction.message.instructions
    .filter((ix) => ix.programId.equals(MEMO_PROGRAM_ID) && isParsed(ix) && typeof ix.parsed === "string")
    .map((ix) => (ix as ParsedInstruction).parsed as string);
  const memo = memos.length === 1 ? memos[0] : null; // a DAMMA registration carries exactly one memo
  return {
    signature,
    found: true,
    failed: tx.meta?.err != null,
    slot: tx.slot,
    block_time: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    fee_payer: keys[0]?.pubkey.toBase58() ?? null,
    signers: keys.filter((k) => k.signer).map((k) => k.pubkey.toBase58()),
    memo,
    sha256: parseMemo(memo),
  };
}

/** Devnet connection for the check. In the browser it always talks to Solana's public devnet RPC. */
export function devnet(url: string = clusterApiUrl(CLUSTER)): Connection {
  if (/mainnet/i.test(url)) throw new Error("Devnet only: a mainnet RPC is not allowed.");
  return new Connection(url, { commitment: "confirmed", fetch: globalThis.fetch.bind(globalThis) });
}

export async function readOnChain(signature: string, conn: Pick<Connection, "getParsedTransaction"> = devnet()): Promise<OnChain> {
  const tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  return fromParsedTx(signature, tx);
}

export interface Check {
  id: "on_chain" | "memo" | "hash" | "issuer";
  ok: boolean;
  label: string;
  detail: string;
}

export interface Verdict {
  ok: boolean;
  recomputed: string;
  checks: Check[];
}

/**
 * Compares the report with the registration. `issuer` is the DAMMA issuer address to expect; without
 * it, the issuer check is left out (the hash still has to match).
 */
export function judge(recomputed: string, chain: OnChain, issuer?: string | null): Verdict {
  const checks: Check[] = [
    {
      id: "on_chain",
      ok: chain.found && !chain.failed,
      label: `Transaction confirmed on Solana ${CLUSTER}`,
      detail: !chain.found ? "Not found on this cluster." : chain.failed ? "Found, but its execution failed." : `Slot ${chain.slot}${chain.block_time ? `, ${chain.block_time.slice(0, 19).replace("T", " ")} UTC` : ""}.`,
    },
    {
      id: "memo",
      ok: chain.sha256 !== null,
      label: "It carries one DAMMA memo",
      detail: chain.sha256 ? `Memo: ${chain.memo}` : chain.memo ? `Not a DAMMA memo: ${chain.memo}` : "No single SPL Memo in this transaction.",
    },
    {
      id: "hash",
      ok: chain.sha256 !== null && chain.sha256 === recomputed,
      label: "The memo hash equals the SHA-256 of this report",
      detail: chain.sha256 === null ? `Recomputed: ${recomputed}` : chain.sha256 === recomputed ? recomputed : `On chain: ${chain.sha256}. Recomputed: ${recomputed}. The report is not the one registered.`,
    },
  ];
  if (issuer) {
    const ok = chain.fee_payer === issuer && chain.signers.includes(issuer);
    checks.push({
      id: "issuer",
      ok,
      label: "Issued (paid and signed) by DAMMA",
      detail: ok ? `Issuer ${issuer}; co-signed by ${chain.signers.filter((s) => s !== issuer).join(", ") || "no one"}.` : `Expected issuer ${issuer}; paid by ${chain.fee_payer ?? "unknown"}.`,
    });
  }
  return { ok: checks.every((c) => c.ok), recomputed, checks };
}

/** Full check: report (the "report" object of /api/report/{id}) against a transaction signature. */
export async function verifyReport(report: unknown, signature: string, issuer?: string | null, conn?: Pick<Connection, "getParsedTransaction">): Promise<Verdict & { chain: OnChain }> {
  const [recomputed, chain] = await Promise.all([reportHash(report), readOnChain(signature, conn)]);
  return { ...judge(recomputed, chain, issuer), chain };
}
