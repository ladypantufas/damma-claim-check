"use client";

// Register a report on Solana devnet: DAMMA signs and pays on the server, the user's
// DAMMA Wallet (a devnet key pair kept in this browser, no funds needed) co-signs.

import { useEffect, useState } from "react";
import { Keypair, Transaction } from "@solana/web3.js";

const WALLET_KEY = "damma-wallet-devnet";

interface Registration { signature: string; cosigner: string; memo: string; registered_at: string; explorer: string }

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The DAMMA Wallet: created on the first visit, kept in this browser (devnet only). */
function wallet(): Keypair {
  const saved = localStorage.getItem(WALLET_KEY);
  if (saved) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved) as number[]));
  const k = Keypair.generate();
  localStorage.setItem(WALLET_KEY, JSON.stringify(Array.from(k.secretKey)));
  return k;
}

async function post(body: unknown) {
  const res = await fetch("/api/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export default function RegisterPanel({ reportId, sha256 }: { reportId: string; sha256: string }) {
  const [reg, setReg] = useState<Registration | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/register?id=${reportId}`).then((r) => r.json()).then((d) => d.registration && setReg(d.registration)).catch(() => {});
  }, [reportId]);

  async function register() {
    setBusy(true);
    setError(null);
    try {
      const w = wallet();
      const first = await post({ report_id: reportId, wallet: w.publicKey.toBase58() });
      if (first.registration) return setReg(first.registration);
      const tx = Transaction.from(fromB64(first.tx));
      tx.partialSign(w); // co-signature of the user's DAMMA Wallet
      const done = await post({ report_id: reportId, signed_tx: toB64(tx.serialize()) });
      setReg(done.registration);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
      <h2 className="text-lg font-semibold">Registered on Solana</h2>
      {reg ? (
        <>
          <p>
            The SHA-256 of this report is on Solana devnet, issued by DAMMA and co-signed by the DAMMA Wallet{" "}
            <span className="font-mono text-xs">{reg.cosigner.slice(0, 6)}…{reg.cosigner.slice(-4)}</span>, on {reg.registered_at.slice(0, 16).replace("T", " ")} UTC.
          </p>
          <p className="font-mono text-xs break-all">Memo: {reg.memo}</p>
          <a href={reg.explorer} className="w-fit underline" target="_blank" rel="noreferrer">See the transaction on Solana Explorer (devnet)</a>
          <p className="text-xs text-ink-soft">
            Anyone can check it: the SHA-256 of the canonical JSON of this report must equal the hash in the memo.{" "}
            <a href={`/verify?id=${reportId}`} className="underline">Verify it yourself</a>
          </p>
        </>
      ) : (
        <>
          <p className="text-ink-soft">
            Not registered yet. Registering writes this report&apos;s hash (<span className="font-mono text-xs">{sha256.slice(0, 12)}…</span>) on Solana devnet, so it can never be changed without anyone noticing. DAMMA pays the fee; devnet only.
          </p>
          <button onClick={register} disabled={busy} className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "Registering..." : "Register on Solana (devnet)"}
          </button>
        </>
      )}
      {error && <p className="text-warn">{error}</p>}
    </section>
  );
}
