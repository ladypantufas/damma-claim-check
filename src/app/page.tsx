// Home (14/12/2026, Bianca): the DAMMA identity redrawn from scratch for this repo. Full-width
// bands in petrol, cream and wine, the mosaic of squares and quarter circles, big Jost titles,
// the motto, and the example report shown as a sheet of paper. No method on public pages.

import Link from "next/link";
import { T } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";
import PartnerBlock from "@/components/PartnerBlock";
import Mosaic, { SheetEdge, SMALL_MOSAIC } from "@/components/Mosaic";
import { MOTTO, Motto, SiteFooter, SiteHeader } from "@/components/SiteChrome";

const TILES: { title: [string, string]; body: [string, string]; href?: string; tone: string }[] = [
  {
    title: ["DAMMA News", "DAMMA News"],
    body: ["Real public content with the DAMMA seal on what was checked. Call @damma in the comments and get a report you can verify on Solana.", "Conteúdos públicos reais, com o selo DAMMA no que já foi checado. Chame @damma nos comentários e receba um laudo que pode ser conferido na Solana."],
    href: "/news",
    tone: "bg-petrol text-cream",
  },
  {
    title: ["Check content", "Checar conteúdo"],
    body: ["Paste a link or any content you saw. Check the content alone, or the content and its authors, and get a report.", "Cole um link ou qualquer conteúdo que você viu. Cheque só o conteúdo, ou o conteúdo e os autores, e receba um laudo."],
    href: "/damma",
    tone: "bg-[#efdccf] text-petrol",
  },
  {
    title: ["Watchlist", "Lista de tokens"],
    body: ["Search Solana tokens by name or contract address and follow them.", "Busque tokens da Solana por nome ou endereço de contrato e acompanhe."],
    tone: "bg-wine text-cream",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-cream">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="overflow-hidden bg-petrol text-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-16 md:grid-cols-[1.15fr_1fr] md:items-center md:py-20">
            <div className="flex flex-col gap-8">
              <h1 className="text-5xl font-medium leading-[1.05] md:text-6xl">
                <T en="Verified news for the Solana tokens you watch." pt="Notícias verificadas sobre os tokens da Solana que você acompanha." />
              </h1>
              <p className="max-w-xl text-lg text-cream/75">
                <T
                  en="Every numeric claim is checked against CoinGecko market data at the time it was published. Each report is hashed and anchored on Solana, so anyone can verify it was not changed."
                  pt="Cada número citado é checado com os dados de mercado da CoinGecko na hora da publicação. Cada laudo tem seu hash gravado na Solana, e qualquer pessoa pode conferir que ele não foi alterado."
                />
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Link href="/damma" className="rounded-sm bg-wine px-7 py-3.5 font-medium text-cream hover:brightness-110"><T en="Check content" pt="Checar um conteúdo" /></Link>
                <Link href="/about" className="border-b border-cream/50 pb-0.5 text-cream hover:border-cream"><T en="What we deliver" pt="O que entregamos" /></Link>
              </div>
              <Motto words={MOTTO} />
            </div>
            <Mosaic className="aspect-square w-full" />
          </div>
        </section>

        {/* Example report as a sheet of paper */}
        <section className="bg-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-20 md:grid-cols-[1fr_1.1fr] md:items-center">
            <div className="flex flex-col gap-4 text-petrol">
              <h2 className="text-4xl font-medium leading-tight md:text-5xl"><T en="See it working." pt="Veja funcionando." /></h2>
              <p className="text-lg text-petrol/75">
                <T en="A real CoinDesk content, checked and registered. Open the report, then verify it on Solana yourself." pt="Um conteúdo real da CoinDesk, checado e registrado. Abra o laudo e depois confira você mesmo na Solana." />
              </p>
            </div>
            <div className="bg-[#fdf8f4] shadow-[0_20px_50px_-20px_rgba(5,36,39,0.35)]">
              <SheetEdge />
              <div className="flex flex-col gap-5 p-8">
                <p className="font-display text-xs font-semibold uppercase tracking-[0.25em] text-wine"><T en="Example report · FinaNews" pt="Laudo de exemplo · FinaNews" /></p>
                <p className="border-b-2 border-petrol pb-4 font-display text-2xl text-petrol">CoinDesk</p>
                <div className="flex items-center justify-between gap-4 border border-line px-4 py-3">
                  <span className="text-petrol"><T en="Market numbers that match CoinGecko" pt="Números de mercado que batem com a CoinGecko" /></span>
                  <span className="shrink-0 rounded-sm bg-ok px-2.5 py-1 text-sm font-semibold text-white">5 / 8</span>
                </div>
                <div className="flex items-center justify-between gap-4 border border-line px-4 py-3">
                  <span className="text-petrol"><T en="Registered on Solana" pt="Registrado na Solana" /></span>
                  <span className="shrink-0 rounded-sm border border-petrol px-2.5 py-1 text-sm font-semibold text-petrol">devnet</span>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="rounded-sm bg-wine px-5 py-2.5 text-sm font-medium text-cream"><T en="Open the report" pt="Abrir o laudo" /></Link>
                  <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="rounded-sm border border-wine px-5 py-2.5 text-sm font-medium text-wine"><T en="Verify it on Solana" pt="Confira na Solana" /></Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* What is inside DAMMA */}
        <section className="bg-cream">
          <div className="mx-auto w-full max-w-6xl px-6 pb-20">
            <div className="grid md:grid-cols-3">
              {TILES.map((t, i) => (
                <div key={t.title[0]} className={`flex min-h-64 flex-col gap-3 p-7 ${t.tone}`}>
                  <span className="font-display text-5xl font-light">{i + 1}</span>
                  <h3 className="mt-auto text-2xl font-medium"><T en={t.title[0]} pt={t.title[1]} /></h3>
                  <p className="text-sm opacity-80"><T en={t.body[0]} pt={t.body[1]} /></p>
                  {t.href ? (
                    <Link href={t.href} className="w-fit border-b border-current pb-0.5 text-sm font-medium"><T en="Open" pt="Abrir" /> →</Link>
                  ) : (
                    <p className="text-sm font-medium opacity-70"><T en="Coming soon" pt="Em breve" /></p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Partner wallets */}
        <section className="bg-petrol">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-16">
            <PartnerBlock dark />
            <Link href="/news" className="w-fit rounded-sm bg-cream px-6 py-3 text-sm font-medium text-petrol"><T en="See DAMMA News" pt="Ver a DAMMA News" /></Link>
          </div>
        </section>

        {/* Final call */}
        <section className="overflow-hidden bg-wine text-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-16 md:grid-cols-[1.5fr_1fr] md:items-center">
            <div className="flex flex-col gap-6">
              <h2 className="text-4xl font-medium leading-tight md:text-5xl"><T en="Bring the content you saw." pt="Traga o conteúdo que você viu." /></h2>
              <p className="text-lg text-cream/80"><T en="Paste a link or a text and get a public report in three blocks." pt="Cole um link ou um texto e receba um laudo público em três blocos." /></p>
              <Link href="/damma" className="w-fit rounded-sm bg-cream px-7 py-3.5 font-medium text-petrol"><T en="Check content" pt="Checar um conteúdo" /></Link>
            </div>
            <Mosaic cells={SMALL_MOSAIC} className="ml-auto hidden aspect-square w-full max-w-xs md:block" />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
