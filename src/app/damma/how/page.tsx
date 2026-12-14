// How DAMMA checks: the 6 steps and the public routes, moved out of the account home (14/12/2026).

import Link from "next/link";

const STEPS = [
  ["Integrity", "Was the text changed from the page it came from? (AI-generated content is not detected yet.)"],
  ["Sources and authors", "Who said it, and do they have an interest in it?"],
  ["Thematic module", "The rules of the field. Here: market claims, checked against CoinGecko, SEC filings and daily prices."],
  ["Report", "Data, method and result, in plain language."],
  ["On-chain record", "The report's SHA-256 is written on Solana, so anyone can verify it was never changed."],
  ["Delivery", "A link anyone can open, inside any wallet or app."],
];

export default function HowDammaChecks() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <h1 className="text-3xl font-semibold">How DAMMA checks</h1>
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
    </div>
  );
}
