// Register a report's hash on Solana devnet (SPL Memo).
// GET  /api/register?id=<report>                         -> the registration, if any
// POST /api/register { report_id, wallet }                -> { tx }: built and signed by DAMMA, for the wallet to co-sign
// POST /api/register { report_id, signed_tx }             -> checks the co-signed tx, sends it, saves the registration
// The hash comes from the database, never from the browser.

import { PublicKey } from "@solana/web3.js";
import { isReportId } from "@/lib/report/store";
import { buildRegisterTx, checkSignedTx, CLUSTER, confirmed, connection, explorerUrl, issuerKeypair, memoText, RegisterError } from "@/lib/solana/register";
import { loadRegistration, saveRegistration, storedHash } from "@/lib/solana/store";
import { rateLimit } from "@/lib/ratelimit";

const withLink = <T extends { signature: string }>(r: T) => ({ ...r, explorer: explorerUrl(r.signature) });

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!isReportId(id)) return Response.json({ error: "Invalid report id." }, { status: 400 });
  const r = await loadRegistration(id);
  return Response.json({ registration: r ? withLink(r) : null });
}

export async function POST(request: Request) {
  const limited = await rateLimit(request, "register"); // each registration spends the issuer's SOL
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { report_id?: unknown; wallet?: unknown; signed_tx?: unknown } | null;
  const id = typeof body?.report_id === "string" ? body.report_id : "";
  if (!isReportId(id)) return Response.json({ error: "Invalid report id." }, { status: 400 });
  try {
    const already = await loadRegistration(id);
    if (already) return Response.json({ registration: withLink(already) });
    const sha = await storedHash(id);
    if (!sha) return Response.json({ error: "Report not found." }, { status: 404 });
    const issuer = issuerKeypair();
    const conn = connection();

    if (typeof body?.signed_tx === "string") {
      const { tx, wallet } = checkSignedTx(body.signed_tx, sha, issuer.publicKey);
      // lastValidBlockHeight does not survive serialization (Transaction.from leaves it undefined, and
      // confirming with it fails at once even when the transaction lands: seen on devnet 13/12/2026).
      // A blockhash lives at most 150 blocks, so the current height + 150 is a safe upper bound.
      const lastValidBlockHeight = (await conn.getBlockHeight("confirmed")) + 150;
      const signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
      await confirmed(conn, signature, tx.recentBlockhash!, lastValidBlockHeight);
      const reg = { report_id: id, sha256: sha, cluster: CLUSTER, signature, issuer: issuer.publicKey.toBase58(), cosigner: wallet.toBase58(), memo: memoText(sha), registered_at: new Date().toISOString() };
      await saveRegistration(reg);
      return Response.json({ registration: withLink(reg) });
    }

    if (typeof body?.wallet !== "string") return Response.json({ error: "Missing wallet." }, { status: 400 });
    let wallet: PublicKey;
    try {
      wallet = new PublicKey(body.wallet);
    } catch {
      return Response.json({ error: "Invalid wallet address." }, { status: 400 });
    }
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    return Response.json({ tx: buildRegisterTx(sha, wallet, issuer, blockhash, lastValidBlockHeight), memo: memoText(sha), issuer: issuer.publicKey.toBase58() });
  } catch (e) {
    if (e instanceof RegisterError) return Response.json({ error: e.message }, { status: 400 });
    console.error("register:", e);
    return Response.json({ error: `Registration failed: ${(e as Error).message}` }, { status: 502 });
  }
}
