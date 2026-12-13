// Step 5 of the DAMMA method: the report's SHA-256 goes on Solana devnet in an SPL Memo
// (architecture doc, approved 11/12/2026). DAMMA is the issuer: it pays and signs on the
// server, with DAMMA_ISSUER_SECRET_KEY (env only, never in the code or the chat). The
// user's DAMMA Wallet co-signs in the browser ("request of the user, report of DAMMA").
// Devnet only: a mainnet RPC is refused.

import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const CLUSTER = "devnet";
export const memoText = (sha256: string) => `DAMMA claimcheck v1 ${sha256}`;
export const explorerUrl = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER}`;

export class RegisterError extends Error {}

export function rpcUrl(): string {
  const url = process.env.SOLANA_RPC_URL?.trim() || "https://api.devnet.solana.com";
  if (/mainnet/i.test(url)) throw new RegisterError("Devnet only: a mainnet RPC is not allowed.");
  return url;
}

export function connection(): Connection {
  // The global fetch follows the environment's proxy settings; web3.js's own fetch does not.
  return new Connection(rpcUrl(), { commitment: "confirmed", fetch: globalThis.fetch.bind(globalThis) });
}

/** The issuer key, from base58 or a JSON byte array (the format of solana-keygen files). */
export function issuerKeypair(raw = process.env.DAMMA_ISSUER_SECRET_KEY): Keypair {
  const v = raw?.trim();
  if (!v) throw new RegisterError("DAMMA_ISSUER_SECRET_KEY is not set: the report cannot be registered.");
  const bytes = v.startsWith("[") ? Uint8Array.from(JSON.parse(v) as number[]) : bs58.decode(v);
  return Keypair.fromSecretKey(bytes);
}

/** Memo instruction signed by both the issuer and the user's wallet. */
export function memoInstruction(sha256: string, issuer: PublicKey, wallet: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [
      { pubkey: issuer, isSigner: true, isWritable: false },
      { pubkey: wallet, isSigner: true, isWritable: false },
    ],
    data: Buffer.from(memoText(sha256), "utf8"),
  });
}

/** Builds the transaction, DAMMA pays and signs its part. Returns it for the wallet to co-sign. */
export function buildRegisterTx(sha256: string, wallet: PublicKey, issuer: Keypair, blockhash: string, lastValidBlockHeight: number): string {
  const tx = new Transaction({ feePayer: issuer.publicKey, blockhash, lastValidBlockHeight }).add(memoInstruction(sha256, issuer.publicKey, wallet));
  tx.partialSign(issuer);
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

/**
 * Checks a co-signed transaction before it is sent: only one memo, with this report's hash,
 * paid by the issuer, every signature present and valid. Returns the wallet that co-signed.
 */
export function checkSignedTx(b64: string, sha256: string, issuer: PublicKey): { tx: Transaction; wallet: PublicKey } {
  const tx = Transaction.from(Buffer.from(b64, "base64"));
  if (!tx.feePayer?.equals(issuer)) throw new RegisterError("The transaction is not paid by the DAMMA issuer.");
  if (tx.instructions.length !== 1) throw new RegisterError("The transaction must have exactly one instruction.");
  const ix = tx.instructions[0];
  if (!ix.programId.equals(MEMO_PROGRAM_ID)) throw new RegisterError("The instruction is not an SPL Memo.");
  if (ix.data.toString("utf8") !== memoText(sha256)) throw new RegisterError("The memo does not carry this report's hash.");
  const signers = ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey);
  const wallet = signers.find((k) => !k.equals(issuer));
  if (signers.length !== 2 || !wallet || !signers.some((k) => k.equals(issuer))) throw new RegisterError("The memo must be signed by the issuer and one wallet.");
  if (!tx.verifySignatures()) throw new RegisterError("A signature is missing or invalid.");
  return { tx, wallet };
}

/**
 * Waits for the transaction. If waiting fails (timeout, expiry), asks the cluster for its status
 * before giving up: a transaction that landed must be saved, or a retry would register it twice.
 */
export async function confirmed(conn: Pick<Connection, "confirmTransaction" | "getSignatureStatuses">, signature: string, blockhash: string, lastValidBlockHeight: number): Promise<void> {
  let err: unknown = null;
  try {
    err = (await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed")).value.err;
  } catch (e) {
    const status = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
    if (!status || !status.confirmationStatus || status.confirmationStatus === "processed") throw e;
    err = status.err;
  }
  if (err) throw new RegisterError(`The transaction failed on ${CLUSTER}: ${JSON.stringify(err)}`);
}

export const toBase58 = (k: PublicKey) => k.toBase58();
