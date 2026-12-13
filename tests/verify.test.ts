// SYNTHETIC (no network): independent check of a report against its Solana registration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { canonicalJson, sha256Hex } from "../src/lib/report/canonical";
import { MEMO_PROGRAM_ID, memoText } from "../src/lib/solana/register";
import { fromParsedTx, judge, parseMemo, reportHash, verifyReport } from "../src/lib/solana/verify";

const report = { report_id: "r1", claims: [{ metric: "price", value: 1.5 }], b: null, a: "ção" };
const SHA = sha256Hex(canonicalJson(report));
const issuer = Keypair.generate().publicKey;
const wallet = Keypair.generate().publicKey;
const SIG = "5".repeat(88);

function parsedTx(memos: string[], opts: { payer?: typeof issuer; err?: unknown } = {}): ParsedTransactionWithMeta {
  const payer = opts.payer ?? issuer;
  return {
    slot: 123,
    blockTime: 1797163200,
    meta: { err: opts.err ?? null } as ParsedTransactionWithMeta["meta"],
    transaction: {
      signatures: [SIG],
      message: {
        accountKeys: [
          { pubkey: payer, signer: true, writable: true, source: "transaction" },
          { pubkey: wallet, signer: true, writable: false, source: "transaction" },
          { pubkey: MEMO_PROGRAM_ID, signer: false, writable: false, source: "transaction" },
        ],
        instructions: memos.map((m) => ({ program: "spl-memo", programId: MEMO_PROGRAM_ID, parsed: m })),
        recentBlockhash: "x",
      },
    },
  } as ParsedTransactionWithMeta;
}

test("the browser hash (Web Crypto) equals the server hash (node:crypto)", async () => {
  assert.equal(await reportHash(report), SHA);
  assert.equal(await reportHash({ a: "ção", b: null, claims: [{ value: 1.5, metric: "price" }], report_id: "r1" }), SHA); // key order does not matter
});

test("parseMemo reads only DAMMA memos", () => {
  assert.equal(parseMemo(memoText(SHA)), SHA);
  assert.equal(parseMemo(`DAMMA claimcheck v2 ${SHA}`), null);
  assert.equal(parseMemo("hello"), null);
  assert.equal(parseMemo(null), null);
});

test("registered report: every check passes, issuer included", () => {
  const v = judge(SHA, fromParsedTx(SIG, parsedTx([memoText(SHA)])), issuer.toBase58());
  assert.equal(v.ok, true);
  assert.deepEqual(v.checks.map((c) => c.id), ["on_chain", "memo", "hash", "issuer"]);
});

test("one changed character in the report: hash check fails", async () => {
  const chain = fromParsedTx(SIG, parsedTx([memoText(SHA)]));
  const v = judge(await reportHash({ ...report, a: "cão" }), chain, issuer.toBase58());
  assert.equal(v.ok, false);
  assert.equal(v.checks.find((c) => c.id === "hash")?.ok, false);
});

test("not found, failed, two memos, other payer: not verified", () => {
  assert.equal(judge(SHA, fromParsedTx(SIG, null)).checks[0].ok, false);
  assert.equal(judge(SHA, fromParsedTx(SIG, parsedTx([memoText(SHA)], { err: { InstructionError: [0, "x"] } }))).ok, false);
  assert.equal(judge(SHA, fromParsedTx(SIG, parsedTx([memoText(SHA), memoText(SHA)]))).ok, false);
  const other = fromParsedTx(SIG, parsedTx([memoText(SHA)], { payer: Keypair.generate().publicKey }));
  assert.equal(judge(SHA, other).ok, true); // without an issuer to expect, only the hash is checked
  assert.equal(judge(SHA, other, issuer.toBase58()).ok, false);
});

test("verifyReport reads the transaction through the given connection", async () => {
  const conn = { getParsedTransaction: async () => parsedTx([memoText(SHA)]) };
  const v = await verifyReport(report, SIG, issuer.toBase58(), conn as never);
  assert.equal(v.ok, true);
  assert.equal(v.chain.block_time, "2026-12-13T12:00:00.000Z");
});

test("post reports: the hash covers the body without its own sha256 field", async () => {
  const body = { version: "damma-postcheck-1", report_id: "p1", text: "SOL up 10%" };
  const sha = sha256Hex(canonicalJson(body));
  assert.equal(await reportHash({ ...body, sha256: sha }), sha); // as stored and served by /api/report/{id}
  assert.equal(await reportHash({ report_id: "a1", sha256: "x" }), sha256Hex(canonicalJson({ report_id: "a1", sha256: "x" }))); // article reports: untouched
});
