// What DAMMA delivers (14/12/2026, Bianca): one page for the public and the jury. What the person
// gets, the three blocks, the proof on Solana and what stays out on purpose. No method, no rule
// codes, no tolerances; partnerships only as a proposal. Layout follows the Impeccable design
// principles (Apache 2.0, used as guidance only, no code copied): editorial type, tinted
// neutrals, no nested cards, no identical card grids. Visual identity (bands, mosaic, motto) redrawn
// from scratch on 14/12/2026 to match the home.

import Link from "next/link";
import PartnerBlock from "@/components/PartnerBlock";
import { T } from "@/lib/i18n";
import Mosaic, { SMALL_MOSAIC } from "@/components/Mosaic";
import { MOTTO, Motto, SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";

const JOURNEY: [string, string, string, string][] = [
  ["Bring the content", "Paste a link or a text, or call @damma in the comments of DAMMA News.", "Traga o conteúdo", "Cole um link ou um texto, ou chame @damma nos comentários da DAMMA News."],
  ["Read the report", "Page 1 shows the result. Page 2 lists what stays outside the blocks.", "Leia o laudo", "A página 1 mostra o resultado. A página 2 lista o que ficou fora dos blocos."],
  ["Carry the seal", "Checked content gets the DAMMA seal. Copy the result and paste it where you found the content.", "Leve o selo", "O conteúdo checado ganha o selo DAMMA. Copie o resultado e cole onde encontrou o conteúdo."],
  ["Prove it on Solana", "The report's fingerprint goes on Solana. Anyone can check that it was never changed.", "Prove na Solana", "A impressão digital do laudo vai para a Solana. Qualquer pessoa confere que ele nunca foi alterado."],
];

const BLOCKS: { name: [string, string]; asks: [string, string]; sources: string }[] = [
  {
    name: ["Journalistic", "Jornalístico"],
    asks: ["Which facts does the content state, and what source does it give for each? Facts with an official record are compared with it.", "Quais fatos o conteúdo afirma e que fonte dá para cada um? Fatos com registro oficial são comparados com ele."],
    sources: "Banco Central do Brasil",
  },
  {
    name: ["FinaNews", "FinaNews"],
    asks: ["Do the market numbers match public data at the time of publication?", "Os números de mercado batem com os dados públicos na hora da publicação?"],
    sources: "CoinGecko · brapi.dev · Banco Central do Brasil · Tesouro Direto · SEC EDGAR",
  },
  {
    name: ["Compliance", "Compliance"],
    asks: ["Who is speaking, with what interest, and is there promotional language or a buy or sell call? Context, never a verdict about a person.", "Quem fala, com que interesse, e há linguagem promocional ou chamada de compra ou venda? Contexto, nunca um veredito sobre uma pessoa."],
    sources: "",
  },
];

const OUT: [string, string][] = [
  ["Opinions and predictions are listed, never rated.", "Opiniões e previsões são listadas, nunca avaliadas."],
  ["Statements outside the blocks are counted and shown on page 2, not analysed.", "Afirmações fora dos blocos são contadas e mostradas na página 2, sem análise."],
  ["Content fetched in English stays in English, so nothing is lost in translation.", "O que é buscado em inglês fica em inglês, para nada se perder na tradução."],
  ["Nobody connects a wallet to DAMMA.", "Ninguém conecta a própria carteira à DAMMA."],
  ["It is not investment advice.", "Não é recomendação de investimento."],
];

export default function About() {
  const tones = ["bg-petrol text-cream", "bg-[#efdccf] text-petrol", "bg-petrol text-cream", "bg-wine text-cream"];
  return (
    <div className="flex flex-1 flex-col bg-cream">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="overflow-hidden bg-petrol text-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-16 md:grid-cols-[1.4fr_1fr] md:items-center md:py-20">
            <div className="flex flex-col gap-8">
              <p className="font-display text-xs uppercase tracking-[0.35em] text-clay">DAMMA Claim Check</p>
              <h1 className="text-5xl font-medium leading-[1.05] md:text-6xl">
                <T en="A public report for every piece of market content." pt="Um laudo público para cada conteúdo de mercado." />
              </h1>
              <p className="max-w-xl text-lg text-cream/75">
                <T
                  en="DAMMA reads what you saw, compares it with public data and tells you, in plain language, what matches, what does not and what nobody can check yet."
                  pt="A DAMMA lê o que você viu, compara com dados públicos e diz, em linguagem simples, o que bate, o que não bate e o que ainda ninguém consegue checar."
                />
              </p>
              <div className="flex flex-wrap gap-4">
                <Link href="/damma" className="rounded-sm bg-wine px-7 py-3.5 font-medium text-cream hover:brightness-110"><T en="Check content" pt="Checar um conteúdo" /></Link>
                <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="rounded-sm border border-cream/60 px-7 py-3.5 font-medium text-cream hover:border-cream"><T en="See a real report" pt="Ver um laudo real" /></Link>
              </div>
            </div>
            <div className="flex flex-col gap-10">
              <p className="border-l-4 border-clay pl-6 font-display text-3xl leading-snug">
                <T en="We do not judge people. We check what the content says." pt="Não julgamos pessoas. Checamos o que o conteúdo diz." />
              </p>
              <Motto words={MOTTO} />
            </div>
          </div>
        </section>

        {/* Journey */}
        <section className="bg-cream text-petrol">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-20">
            <h2 className="max-w-2xl text-4xl font-medium leading-tight md:text-5xl"><T en="What you get, in four steps." pt="O que você recebe, em quatro passos." /></h2>
            <ol className="grid sm:grid-cols-2 md:grid-cols-4">
              {JOURNEY.map(([title, body, titlePt, bodyPt], i) => (
                <li key={title} className={`flex min-h-60 flex-col gap-3 p-7 ${tones[i]}`}>
                  <span className="font-display text-5xl font-light">{i + 1}</span>
                  <p className="mt-auto font-display text-xl font-medium"><T en={title} pt={titlePt} /></p>
                  <p className="text-sm opacity-80"><T en={body} pt={bodyPt} /></p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Three blocks */}
        <section className="bg-cream text-petrol">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 pb-20 md:grid-cols-[1fr_1.6fr]">
            <div className="flex flex-col gap-4">
              <h2 className="text-4xl font-medium leading-tight"><T en="Three blocks, one report." pt="Três blocos, um laudo." /></h2>
              <p className="text-petrol/75">
                <T
                  en="Every report reads the content through three blocks at once. There is no single score: each block says what it found."
                  pt="Todo laudo lê o conteúdo por três blocos ao mesmo tempo. Não há nota única: cada bloco diz o que encontrou."
                />
              </p>
            </div>
            <div className="flex flex-col border-t-2 border-petrol">
              {BLOCKS.map((b) => (
                <div key={b.name[0]} className="flex flex-col gap-1.5 border-b border-petrol/15 py-6">
                  <h3 className="text-2xl font-medium text-wine"><T en={b.name[0]} pt={b.name[1]} /></h3>
                  <p><T en={b.asks[0]} pt={b.asks[1]} /></p>
                  {b.sources && <p className="text-xs uppercase tracking-[0.15em] text-petrol/60"><T en="Public data" pt="Dados públicos" />: {b.sources}</p>}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Proof */}
        <section className="bg-petrol text-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-20 md:grid-cols-2 md:items-center">
            <div className="flex flex-col gap-5">
              <h2 className="text-4xl font-medium leading-tight"><T en="Proof anyone can check." pt="Prova que qualquer pessoa confere." /></h2>
              <p className="text-cream/75">
                <T
                  en="Each report has a fingerprint (SHA-256). It is written on Solana in a memo, so the report cannot be changed without anyone noticing. Checking needs no trust in DAMMA: the page reads Solana directly."
                  pt="Cada laudo tem uma impressão digital (SHA-256). Ela é gravada na Solana num memo, e o laudo não pode ser alterado sem que alguém perceba. Conferir não exige confiar na DAMMA: a página lê a Solana diretamente."
                />
              </p>
              <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="w-fit rounded-sm bg-cream px-6 py-3 text-sm font-medium text-petrol">
                <T en="Verify the example report" pt="Conferir o laudo de exemplo" />
              </Link>
            </div>
            <ol className="flex flex-col font-mono text-sm">
              <li className="border-l-4 border-wine bg-white/5 px-5 py-4"><span className="text-clay">1</span> <T en="report" pt="laudo" /> → SHA-256</li>
              <li className="border-l-4 border-clay bg-white/10 px-5 py-4"><span className="text-clay">2</span> SHA-256 → <T en="memo on Solana (devnet)" pt="memo na Solana (devnet)" /></li>
              <li className="border-l-4 border-cream bg-white/5 px-5 py-4"><span className="text-clay">3</span> <T en="anyone recomputes and compares" pt="qualquer pessoa recalcula e compara" /></li>
            </ol>
          </div>
        </section>

        {/* What stays out */}
        <section className="bg-cream text-petrol">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-20 md:grid-cols-[1fr_1.6fr]">
            <h2 className="text-4xl font-medium leading-tight"><T en="What stays out, on purpose." pt="O que fica de fora, de propósito." /></h2>
            <ul className="flex flex-col border-t-2 border-petrol">
              {OUT.map(([en, pt]) => (
                <li key={en} className="flex items-center gap-4 border-b border-petrol/15 py-4">
                  <svg viewBox="0 0 10 10" className="h-3 w-3 shrink-0" aria-hidden="true"><path d="M0,10 L0,0 A10,10 0 0 1 10,10 Z" fill="var(--wine)" /></svg>
                  <span><T en={en} pt={pt} /></span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Partner wallets */}
        <section className="bg-petrol">
          <div className="mx-auto w-full max-w-6xl px-6 py-16">
            <PartnerBlock dark />
          </div>
        </section>

        {/* Final call */}
        <section className="overflow-hidden bg-wine text-cream">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-16 md:grid-cols-[1.5fr_1fr] md:items-center">
            <div className="flex flex-col gap-6">
              <h2 className="text-4xl font-medium leading-tight md:text-5xl"><T en="See a complete example report." pt="Veja um laudo de exemplo completo." /></h2>
              <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="w-fit rounded-sm bg-cream px-7 py-3.5 font-medium text-petrol"><T en="Open the report" pt="Abrir o laudo" /></Link>
            </div>
            <Mosaic cells={SMALL_MOSAIC} className="ml-auto hidden aspect-square w-full max-w-xs md:block" />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
