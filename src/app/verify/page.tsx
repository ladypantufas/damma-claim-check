"use client";

// Check a report yourself (step 5): the transaction is read straight from Solana devnet's public
// RPC and the SHA-256 is recomputed in this browser. DAMMA's server only hands over the report
// JSON and the signature, and both can be pasted from anywhere instead.

import { useEffect, useState } from "react";
import Link from "next/link";
import { isSignature, verifyReport, type OnChain, type Verdict } from "@/lib/solana/verify";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2 text-sm font-mono";

export default function VerifyPage() {
  const [reportJson, setReportJson] = useState("");
  const [signature, setSignature] = useState("");
  const [issuer, setIssuer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<(Verdict & { chain: OnChain }) | null>(null);

  // /verify?id=<report>: fills the fields from DAMMA (the report and its registration) and runs
  // the check at once. The check itself still reads Solana directly and hashes in this browser.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    Promise.all([fetch(`/api/report/${id}`).then((r) => r.json()), fetch(`/api/register?id=${id}`).then((r) => r.json())])
      .then(([rep, reg]) => {
        if (rep.report) setReportJson(JSON.stringify(rep.report, null, 2));
        else setError(rep.error ?? "Report not found.");
        if (reg.registration) {
          setSignature(reg.registration.signature);
          setIssuer(reg.registration.issuer);
          if (rep.report) void run(rep.report, reg.registration.signature, reg.registration.issuer);
        } else if (rep.report) setError("This report is not registered on Solana yet.");
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  async function run(report: unknown, sig: string, iss: string | null) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await verifyReport(report, sig, iss));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function check() {
    let parsed: { report?: unknown };
    try {
      parsed = JSON.parse(reportJson) as { report?: unknown };
    } catch {
      setError("The report is not valid JSON.");
      return;
    }
    const report = parsed && typeof parsed === "object" && "report" in parsed ? parsed.report : parsed; // accepts /api/report output too
    void run(report, signature.trim(), issuer.trim() || null);
  }

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <Link href="/" className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
            DAMMA Wallet
          </Link>
          <h1 className="text-3xl font-semibold">Verify a report on Solana</h1>
          <p className="text-ink-soft">
            The transaction is read straight from Solana devnet, not from DAMMA, and the SHA-256 of the report is
            computed in your browser. If one character of the report changed, the hashes no longer match.
          </p>
        </header>

        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 text-sm">
          <label className="font-medium">
            Report JSON
            <textarea value={reportJson} onChange={(e) => setReportJson(e.target.value)} rows={10} placeholder='{"report_id": "...", ...}' className={`${input} mt-1`} />
          </label>
          <label className="font-medium">
            Transaction signature
            <input value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="From the Solana Explorer link" className={`${input} mt-1`} />
          </label>
          <label className="font-medium">
            DAMMA issuer address <span className="font-normal text-ink-soft">(optional: also checks who issued it)</span>
            <input value={issuer} onChange={(e) => setIssuer(e.target.value)} className={`${input} mt-1`} />
          </label>
          <button onClick={check} disabled={busy || !reportJson.trim() || !isSignature(signature.trim())} className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "Reading Solana devnet..." : "Verify"}
          </button>
          {error && <p className="text-warn">{error}</p>}
        </section>

        {result && (
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 text-sm">
            <h2 className={`text-lg font-semibold ${result.ok ? "text-accent" : "text-warn"}`}>
              {result.ok ? "Verified: this is the report registered on Solana" : "Not verified"}
            </h2>
            <ul className="flex flex-col gap-2">
              {result.checks.map((c) => (
                <li key={c.id}>
                  <span className={c.ok ? "text-accent" : "text-warn"}>{c.ok ? "✓" : "✗"}</span> {c.label}
                  <p className="font-mono text-xs break-all text-ink-soft">{c.detail}</p>
                </li>
              ))}
            </ul>
            {result.chain.found && (
              <a href={`https://explorer.solana.com/tx/${result.chain.signature}?cluster=devnet`} target="_blank" rel="noreferrer" className="w-fit underline">
                See the transaction on Solana Explorer (devnet)
              </a>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        Not investment advice. This report verifies factual claims against market data only.{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>
      </footer>
    </div>
  );
}
