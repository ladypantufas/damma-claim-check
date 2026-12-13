"use client";

// DAMMA account: where a wallet sends people after an @damma check.
// Shows the check that brought them here, what DAMMA is, and a field to check more links or posts.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { checkLink, checkPostText } from "@/lib/wallet/run";

const STEPS = [
  ["Integrity", "Was the text changed from the page it came from? (AI-generated content is not detected yet.)"],
  ["Sources and authors", "Who said it, and do they have an interest in it?"],
  ["Thematic module", "The rules of the field. Here: market claims, checked against CoinGecko, SEC filings and daily prices."],
  ["Report", "Data, method and result, in plain language."],
  ["On-chain record", "The report's SHA-256 is written on Solana, so anyone can verify it was never changed."],
  ["Delivery", "A link anyone can open, inside any wallet or app."],
];

export default function DammaAccount() {
  const [ids, setIds] = useState<{ post: string | null; report: string | null }>({ post: null, report: null });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    queueMicrotask(() => setIds({ post: q.get("post"), report: q.get("report") }));
  }, []);

  async function run() {
    const value = input.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      if (/^https?:\/\/\S+$/i.test(value)) {
        const r = await checkLink(value);
        router.push(`/report/${r.report_id}`);
      } else {
        const r = await checkPostText(value, null);
        if (!r.saved) throw new Error("The check ran but could not be saved. Try again on the Check a post page.");
        router.push(`/post?id=${r.report_id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const hasCheck = ids.post || ids.report;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">DAMMA</p>
          <h1 className="text-3xl font-semibold">{hasCheck ? "Your check is ready." : "Check what you read, before you act on it."}</h1>
        </header>

        {hasCheck && (
          <section className="flex flex-col gap-3 rounded-2xl border border-accent bg-card p-5">
            <p className="text-sm text-ink-soft">From your @damma reply in the wallet. Each report can be registered on Solana devnet and verified by anyone.</p>
            <div className="flex flex-wrap gap-3">
              {ids.post && <Link href={`/post?id=${ids.post}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">Open the post report</Link>}
              {ids.report && <Link href={`/report/${ids.report}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">Open the report of the linked page</Link>}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="text-lg font-semibold">Check another link or post</h2>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} maxLength={3000} placeholder="Paste a news link (https://…) or the text of a post" className="w-full rounded-lg border border-line p-3 text-sm" />
          <button onClick={run} disabled={busy || !input.trim()} className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "Checking…" : "Check with DAMMA"}
          </button>
          {error && <p className="text-sm text-warn">{error}</p>}
          <p className="text-xs text-ink-soft">
            Want to review each claim before the report? Use <Link href="/check" className="underline">Check a text</Link> or <Link href="/post" className="underline">Check a post</Link>.
          </p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">What DAMMA does</h2>
          <p className="text-ink-soft">
            DAMMA analyzes content and issues a verifiable report. The flow is the same for every field: a base model for integrity and
            sources, then a thematic module built on the academic references of that field.
          </p>
          <ol className="grid gap-3 sm:grid-cols-2">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="rounded-2xl border border-line bg-card p-4 text-sm">
                <p className="font-mono text-xs text-accent">{i + 1}</p>
                <p className="font-semibold">{title}</p>
                <p className="text-ink-soft">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <h2 className="text-lg font-semibold">For wallets and apps</h2>
          <p className="text-ink-soft">The demo wallet calls the same public routes any wallet can call:</p>
          <pre className="overflow-x-auto rounded-lg bg-foreground p-3 font-mono text-xs text-white">{`POST /api/post    { "text": "...", "author_handle": "..." }
POST /api/article { "url": "https://..." }  → /api/extract → /api/report`}</pre>
          <Link href="/wallet" className="w-fit underline">Back to the demo wallet</Link>
        </section>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        Not investment advice. DAMMA verifies factual claims against public data only.{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>.
      </footer>
    </div>
  );
}
