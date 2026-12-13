// SYNTHETIC (no network): registration of a report hash on Solana devnet (SPL Memo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { buildRegisterTx, checkSignedTx, confirmed, issuerKeypair, memoText, rpcUrl, RegisterError } from "../src/lib/solana/register";

const SHA = "a".repeat(64);
const BLOCKHASH = Keypair.generate().publicKey.toBase58(); // any base58 32-byte value works offline
const issuer = Keypair.generate();
const user = Keypair.generate();
const cosign = (b64: string, k: Keypair) => {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  tx.partialSign(k);
  return tx.serialize().toString("base64");
};

test("issuer pays and signs; the wallet co-signs; the server accepts only this report's memo", () => {
  const signed = cosign(buildRegisterTx(SHA, user.publicKey, issuer, BLOCKHASH, 100), user);
  const { wallet, tx } = checkSignedTx(signed, SHA, issuer.publicKey);
  assert.equal(wallet.toBase58(), user.publicKey.toBase58());
  assert.equal(tx.instructions[0].data.toString("utf8"), memoText(SHA));
  assert.throws(() => checkSignedTx(signed, "b".repeat(64), issuer.publicKey), /hash/); // another report
  assert.throws(() => checkSignedTx(signed, SHA, Keypair.generate().publicKey), /issuer/); // another payer
});

test("a transaction without the wallet's signature is refused", () => {
  const unsigned = buildRegisterTx(SHA, user.publicKey, issuer, BLOCKHASH, 100);
  assert.throws(() => checkSignedTx(unsigned, SHA, issuer.publicKey), RegisterError);
});

test("issuer key from env (base58 or JSON array); devnet only", () => {
  assert.equal(issuerKeypair(bs58.encode(issuer.secretKey)).publicKey.toBase58(), issuer.publicKey.toBase58());
  assert.equal(issuerKeypair(JSON.stringify(Array.from(issuer.secretKey))).publicKey.toBase58(), issuer.publicKey.toBase58());
  assert.throws(() => issuerKeypair(""), /DAMMA_ISSUER_SECRET_KEY/);
  const old = process.env.SOLANA_RPC_URL;
  process.env.SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";
  assert.throws(() => rpcUrl(), /Devnet only/);
  process.env.SOLANA_RPC_URL = old ?? "";
  assert.equal(rpcUrl(), "https://api.devnet.solana.com");
});

test("confirmed: a landed transaction is accepted even when waiting fails (devnet bug 13/12/2026)", async () => {
  const expired = async () => { throw new Error("block height exceeded"); };
  const status = (s: unknown) => async () => ({ context: { slot: 1 }, value: [s] });
  const conn = (confirmTransaction: unknown, getSignatureStatuses: unknown) => ({ confirmTransaction, getSignatureStatuses }) as never;
  await confirmed(conn(expired, status({ confirmationStatus: "finalized", err: null })), "sig", "bh", 10); // landed: ok
  await assert.rejects(confirmed(conn(expired, status(null)), "sig", "bh", 10), /block height exceeded/); // never landed
  await assert.rejects(confirmed(conn(expired, status({ confirmationStatus: "confirmed", err: { x: 1 } })), "sig", "bh", 10), RegisterError); // landed, failed
  await confirmed(conn(async () => ({ value: { err: null } }), status(null)), "sig", "bh", 10); // normal path
});
