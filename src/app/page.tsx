// Home: DAMMA Wallet shell. Features arrive in later stages.

import Link from "next/link";
import { DammaLogo } from "@/components/DammaLogo";

const sections = [
  {
    title: "Open the demo wallet",
    body: "A demo wallet with a News tab of real public posts. Reply @damma to any post and get a report you can verify on Solana.",
    href: "/wallet",
  },
  {
    title: "Check a text",
    body: "Paste any text in English or Portuguese and get a report on its numeric market claims.",
    href: "/check",
  },
  {
    title: "Check a post",
    body: "Paste a post you saw (stocks, insider trades, crypto) and see what holds up against the SEC, market data and CoinGecko.",
    href: "/post",
  },
  {
    title: "Watchlist",
    body: "Search Solana tokens by name or contract address and follow them.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="bg-warn-soft px-4 py-2 text-center text-sm font-medium text-warn">
        Demo wallet, devnet only. Never send real funds.
      </div>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-12">
        <header className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <DammaLogo />
            <Link href="/reports" className="rounded-full border border-line bg-card px-4 py-1.5 text-sm">My reports</Link>
          </div>
          <h1 className="text-4xl font-semibold leading-tight">
            Verified news for the Solana tokens you watch.
          </h1>
          <p className="text-lg text-ink-soft">
            Every numeric claim is checked against CoinGecko market data at the
            time it was published. Each report is hashed and anchored on Solana,
            so anyone can verify it was not changed.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          {sections.map((s) => (
            <div
              key={s.title}
              className="rounded-2xl border border-line bg-card p-5"
            >
              <h2 className="mb-2 font-semibold">{s.title}</h2>
              <p className="text-sm text-ink-soft">{s.body}</p>
              {"href" in s && s.href ? (
                <Link href={s.href} className="mt-4 inline-block font-mono text-xs text-accent underline">
                  Open
                </Link>
              ) : (
                <p className="mt-4 font-mono text-xs text-accent">Coming soon</p>
              )}
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        <p>
          Not investment advice. This report verifies factual claims against
          market data only.
        </p>
        <p className="mt-1">
          Data provided by{" "}
          <a
            href="https://www.coingecko.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            CoinGecko
          </a>
          .
        </p>
      </footer>
    </div>
  );
}
