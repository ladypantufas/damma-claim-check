// Verify with DAMMA (14/12/2026): the way into the product, formerly the home page.
// Demo wallet, check content, watchlist. /verify stays the Solana hash check linked from reports.

import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/site/SiteNav";
import { T } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";

const sections = [
  {
    title: ["Check content", "Checar conteúdo"],
    body: ["Paste a link, an article or a post you saw. Check the content alone, or the content and its authors, and get a report.", "Cole um link, uma matéria ou um post que você viu. Cheque só o conteúdo, ou o conteúdo e os autores, e receba um laudo."],
    href: "/damma",
  },
  {
    title: ["Open the demo wallet", "Abrir a carteira demo"],
    body: ["A demo wallet with a News tab of real public posts. Reply @damma to any post and get a report you can verify on Solana.", "Uma carteira demo com uma aba News de posts públicos reais. Responda @damma em qualquer post e receba um laudo que pode ser conferido na Solana."],
    href: "/wallet",
  },
  {
    title: ["Watchlist", "Lista de tokens"],
    body: ["Search Solana tokens by name or contract address and follow them.", "Busque tokens da Solana por nome ou endereço de contrato e acompanhe."],
  },
];

export default function VerifyWithDamma() {
  return (
    <div id="top" className="flex flex-1 flex-col">
      <SiteNav />
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-16 px-4 py-16 sm:px-6 md:py-24">
        <header className="flex max-w-3xl flex-col gap-5">
          <p className="eyebrow text-wine"><T en="Verify with DAMMA" pt="Verifique com a DAMMA" /></p>
          <h1 className="display text-5xl md:text-7xl">
            <T en="Check what you read, before you act on it." pt="Cheque o que você lê antes de agir." />
          </h1>
          <p className="text-lg text-ink-soft">
            <T
              en="Every numeric claim is checked against market data at the time it was published. Each report is hashed and anchored on Solana, so anyone can verify it was not changed."
              pt="Cada número citado é checado com dados de mercado da hora da publicação. Cada laudo tem seu hash gravado na Solana, e qualquer pessoa pode conferir que ele não foi alterado."
            />
          </p>
          <p className="eyebrow w-fit border border-warn/40 px-3 py-1.5 text-warn">
            <T en="Demo wallet, devnet only. Never send real funds." pt="Carteira demo, só devnet. Nunca envie fundos reais." />
          </p>
        </header>

        <section className="grid border-t border-l border-line md:grid-cols-3">
          {sections.map((s, i) => {
            const inner = (
              <>
                <span className="font-mono text-sm text-ink-soft">0{i + 1}</span>
                <h2 className="text-2xl font-medium"><T en={s.title[0]} pt={s.title[1]} /></h2>
                <p className="text-ink-soft"><T en={s.body[0]} pt={s.body[1]} /></p>
                <span className={`eyebrow mt-auto pt-6 ${s.href ? "text-wine" : "text-ink-soft"}`}>
                  {s.href ? <><T en="Open" pt="Abrir" /> <span className="arrow inline-block transition-[translate] group-hover:translate-x-[3px] group-hover:-translate-y-[3px]" aria-hidden>↗</span></> : <T en="Coming soon" pt="Em breve" />}
                </span>
              </>
            );
            const box = "group flex min-h-72 flex-col gap-4 border-r border-b border-line p-6 md:p-8";
            return s.href ? (
              <Link key={s.title[0]} href={s.href} className={`${box} transition-colors hover:bg-card`}>{inner}</Link>
            ) : (
              <div key={s.title[0]} className={box}>{inner}</div>
            );
          })}
        </section>

        <section className="flex flex-col gap-6 border-y border-line py-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-medium"><T en="See it working" pt="Veja funcionando" /></h2>
            <p className="mt-2 text-ink-soft">
              <T en="A real CoinDesk article: 5 of 8 market numbers match CoinGecko. Its report is registered on Solana devnet." pt="Um artigo real da CoinDesk: 5 de 8 números de mercado batem com a CoinGecko. O laudo está registrado na devnet da Solana." />
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="btn">
              <T en="Example report" pt="Laudo de exemplo" /> <span className="arrow" aria-hidden>↗</span>
            </Link>
            <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="btn btn-secondary">
              <T en="Verify it on Solana" pt="Confira na Solana" /> <span className="arrow" aria-hidden>↗</span>
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
