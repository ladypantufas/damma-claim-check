// Home: DAMMA Wallet shell. Features arrive in later stages.

import Link from "next/link";
import { DammaLogo } from "@/components/DammaLogo";
import { LangSwitch, T } from "@/lib/i18n";

const sections = [
  {
    title: ["Open the demo wallet", "Abrir a carteira demo"],
    body: ["A demo wallet with a News tab of real public posts. Reply @damma to any post and get a report you can verify on Solana.", "Uma carteira demo com uma aba News de posts públicos reais. Responda @damma em qualquer post e receba um laudo que pode ser conferido na Solana."],
    href: "/wallet",
  },
  {
    title: ["Check content", "Checar conteúdo"],
    body: ["Paste a link, an article or a post you saw. Check the content alone, or the content and its authors, and get a report.", "Cole um link, uma matéria ou um post que você viu. Cheque só o conteúdo, ou o conteúdo e os autores, e receba um laudo."],
    href: "/damma",
  },
  {
    title: ["Watchlist", "Lista de tokens"],
    body: ["Search Solana tokens by name or contract address and follow them.", "Busque tokens da Solana por nome ou endereço de contrato e acompanhe."],
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="bg-warn-soft px-4 py-2 text-center text-sm font-medium text-warn">
        <T en="Demo wallet, devnet only. Never send real funds." pt="Carteira demo, só devnet. Nunca envie fundos reais." />
      </div>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-12">
        <header className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <DammaLogo />
            <div className="flex items-center gap-3">
              <LangSwitch />
              <Link href="/reports" className="rounded-full border border-line bg-card px-4 py-1.5 text-sm"><T en="My reports" pt="Meus laudos" /></Link>
            </div>
          </div>
          <h1 className="text-4xl font-semibold leading-tight">
            <T en="Verified news for the Solana tokens you watch." pt="Notícias verificadas sobre os tokens da Solana que você acompanha." />
          </h1>
          <p className="text-lg text-ink-soft">
            <T
              en="Every numeric claim is checked against CoinGecko market data at the time it was published. Each report is hashed and anchored on Solana, so anyone can verify it was not changed."
              pt="Cada número citado é checado com os dados de mercado da CoinGecko na hora da publicação. Cada laudo tem seu hash gravado na Solana, e qualquer pessoa pode conferir que ele não foi alterado."
            />
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          {sections.map((s) => (
            <div
              key={s.title[0]}
              className="rounded-2xl border border-line bg-card p-5"
            >
              <h2 className="mb-2 font-semibold"><T en={s.title[0]} pt={s.title[1]} /></h2>
              <p className="text-sm text-ink-soft"><T en={s.body[0]} pt={s.body[1]} /></p>
              {"href" in s && s.href ? (
                <Link href={s.href} className="mt-4 inline-block font-mono text-xs text-accent underline">
                  <T en="Open" pt="Abrir" />
                </Link>
              ) : (
                <p className="mt-4 font-mono text-xs text-accent"><T en="Coming soon" pt="Em breve" /></p>
              )}
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        <p>
          <T en="Not investment advice. This report verifies factual claims against market data only." pt="Não é recomendação de investimento. O laudo checa afirmações factuais só com dados de mercado." />
        </p>
        <p className="mt-1">
          <T en="Data provided by" pt="Dados fornecidos pela" />{" "}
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
