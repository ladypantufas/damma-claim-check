"use client";

// DAMMA account: where a wallet sends people after an @damma check.
// Shows the check that brought them here, what DAMMA is, and a field to check more links or posts.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { checkLink, checkPostText } from "@/lib/wallet/run";
import { DammaLogo } from "@/components/DammaLogo";
import BlockPicker from "@/components/BlockPicker";


export default function DammaAccount() {
  const [ids, setIds] = useState<{ post: string | null; report: string | null }>({ post: null, report: null });
  const [input, setInput] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    queueMicrotask(() => setIds({ post: q.get("post"), report: q.get("report") }));
  }, []);

  // Two ways in (Bianca, 14/12/2026): content only, or content and authors. Both go straight to the report.
  async function run(withAuthors: boolean) {
    const value = input.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      if (/^https?:\/\/\S+$/i.test(value)) {
        const r = await checkLink(value, withAuthors ? handle() : null, withAuthors);
        router.push(`/report/${r.report_id}`);
      } else {
        const r = await checkPostText(value, withAuthors ? handle() : null);
        if (!r.saved) throw new Error("The check ran but could not be saved. Try again on the Check a post page.");
        router.push(`/post?id=${r.report_id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function handle() {
    const a = author.trim().replace(/^@/, "");
    return a ? `@${a}` : null;
  }

  const hasCheck = ids.post || ids.report;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <h1 className="text-3xl font-semibold">{hasCheck ? "Your check is ready." : "Check what you read, before you act on it."}</h1>
        </header>

        {hasCheck && (
          <section className="flex flex-col gap-3 rounded-3xl border border-accent bg-card p-6 shadow-sm">
            <p className="text-sm text-ink-soft">From your @damma reply in the wallet. Each report can be registered on Solana devnet and verified by anyone.</p>
            <div className="flex flex-wrap gap-3">
              {ids.post && <Link href={`/post?id=${ids.post}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">Open the post report</Link>}
              {ids.report && <Link href={`/report/${ids.report}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">Open the report of the linked page</Link>}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-4 rounded-3xl border border-line bg-card p-6 shadow-sm">
          <h2 className="text-xl font-semibold">New check</h2>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} maxLength={3000} placeholder="Paste a news link (https://…) or the text of a post" className="w-full rounded-2xl border border-line p-4 text-sm" />
          <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} placeholder="Author or account, optional (e.g. @handle)" className="rounded-2xl border border-line bg-background px-4 py-3 text-sm" />
          <BlockPicker />
          <div className="flex flex-wrap gap-3">
            <button onClick={() => run(false)} disabled={busy || !input.trim()} className="rounded-full border border-accent px-5 py-2 font-medium text-accent disabled:opacity-50">
              Check content
            </button>
            <button onClick={() => run(true)} disabled={busy || !input.trim()} className="rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
              Check content and authors
            </button>
          </div>
          {busy && <p className="text-sm text-ink-soft">Checking… this can take up to a minute.</p>}
          <p className="text-xs text-ink-soft">Content: the numbers and facts in the text. Authors: also who published it, the outlet and their past checks.</p>
          {error && <p className="text-sm text-warn">{error}</p>}
        </section>

      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        Not investment advice. DAMMA verifies factual claims against public data only.{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>.
      </footer>
    </div>
  );
}
