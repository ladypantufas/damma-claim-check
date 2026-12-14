// What DAMMA delivers (14/12/2026, Bianca): one page for the public and the jury. What the person
// gets, the three blocks, the proof on Solana and what stays out on purpose. No method, no rule
// codes, no tolerances; partnerships only as a proposal. Layout follows the Impeccable design
// principles (Apache 2.0, used as guidance only, no code copied): editorial type, tinted
// neutrals, no nested cards, no identical card grids.

import Link from "next/link";
import { DammaLogo } from "@/components/DammaLogo";
import PartnerBlock from "@/components/PartnerBlock";
import { LangSwitch, T } from "@/lib/i18n";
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
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-6">
        <DammaLogo />
        <nav className="flex flex-wrap items-center gap-4 text-sm">
          <Link href="/news" className="hover:text-accent">News</Link>
          <Link href="/damma" className="hover:text-accent"><T en="New check" pt="Nova checagem" /></Link>
          <Link href="/reports" className="hover:text-accent"><T en="My reports" pt="Meus laudos" /></Link>
          <LangSwitch />
        </nav>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-5xl gap-10 px-6 pb-16 pt-10 md:grid-cols-[1.4fr_1fr] md:items-end">
          <div className="flex flex-col gap-6">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">DAMMA Claim Check</p>
            <h1 className="text-5xl font-semibold leading-[1.05] md:text-6xl">
              <T en="A public report for every piece of market content." pt="Um laudo público para cada conteúdo de mercado." />
            </h1>
            <p className="max-w-xl text-lg text-ink-soft">
              <T
                en="DAMMA reads what you saw, compares it with public data and tells you, in plain language, what matches, what does not and what nobody can check yet."
                pt="A DAMMA lê o que você viu, compara com dados públicos e diz, em linguagem simples, o que bate, o que não bate e o que ainda ninguém consegue checar."
              />
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/damma" className="rounded-full bg-accent px-6 py-3 font-medium text-white"><T en="Check content" pt="Checar um conteúdo" /></Link>
              <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="rounded-full border border-accent px-6 py-3 font-medium text-accent"><T en="See a real report" pt="Ver um laudo real" /></Link>
            </div>
          </div>
          <p className="border-l-4 border-accent pl-5 font-display text-2xl leading-snug text-foreground">
            <T en="We do not judge people. We check what the content says." pt="Não julgamos pessoas. Checamos o que o conteúdo diz." />
          </p>
        </section>

        {/* Journey */}
        <section className="bg-paper">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-16">
            <h2 className="text-3xl font-semibold"><T en="What you get" pt="O que você recebe" /></h2>
            <ol className="grid gap-8 md:grid-cols-4 md:gap-6">
              {JOURNEY.map(([title, body, titlePt, bodyPt], i) => (
                <li key={title} className="flex flex-col gap-2 border-t-2 border-accent pt-4">
                  <span className="font-display text-4xl font-semibold text-accent">{i + 1}</span>
                  <p className="font-semibold"><T en={title} pt={titlePt} /></p>
                  <p className="text-sm text-ink-soft"><T en={body} pt={bodyPt} /></p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Three blocks */}
        <section className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-16 md:grid-cols-[1fr_1.6fr]">
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl font-semibold"><T en="Three blocks, one report" pt="Três blocos, um laudo" /></h2>
            <p className="text-ink-soft">
              <T
                en="Every report reads the content through three blocks at once. There is no single score: each block says what it found."
                pt="Todo laudo lê o conteúdo por três blocos ao mesmo tempo. Não há nota única: cada bloco diz o que encontrou."
              />
            </p>
          </div>
          <div className="flex flex-col divide-y divide-line">
            {BLOCKS.map((b) => (
              <div key={b.name[0]} className="flex flex-col gap-1 py-5 first:pt-0">
                <h3 className="text-xl font-semibold text-accent"><T en={b.name[0]} pt={b.name[1]} /></h3>
                <p><T en={b.asks[0]} pt={b.asks[1]} /></p>
                {b.sources && <p className="font-mono text-xs text-ink-soft"><T en="Public data" pt="Dados públicos" />: {b.sources}</p>}
              </div>
            ))}
          </div>
        </section>

        {/* Proof */}
        <section className="bg-petrol text-white">
          <div className="mx-auto grid w-full max-w-5xl gap-8 px-6 py-16 md:grid-cols-2 md:items-center">
            <div className="flex flex-col gap-3">
              <h2 className="text-3xl font-semibold"><T en="Proof anyone can check" pt="Prova que qualquer pessoa confere" /></h2>
              <p className="text-white/80">
                <T
                  en="Each report has a fingerprint (SHA-256). It is written on Solana in a memo, so the report cannot be changed without anyone noticing. Checking needs no trust in DAMMA: the page reads Solana directly."
                  pt="Cada laudo tem uma impressão digital (SHA-256). Ela é gravada na Solana num memo, e o laudo não pode ser alterado sem que alguém perceba. Conferir não exige confiar na DAMMA: a página lê a Solana diretamente."
                />
              </p>
              <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="w-fit rounded-full bg-white px-5 py-2 text-sm font-medium text-petrol">
                <T en="Verify the example report" pt="Conferir o laudo de exemplo" />
              </Link>
            </div>
            <ol className="flex flex-col gap-3 font-mono text-sm">
              <li className="rounded-xl bg-white/10 px-4 py-3"><span className="text-[#f5b8b3]">1</span> <T en="report" pt="laudo" /> → SHA-256</li>
              <li className="rounded-xl bg-white/10 px-4 py-3"><span className="text-[#f5b8b3]">2</span> SHA-256 → <T en="memo on Solana (devnet)" pt="memo na Solana (devnet)" /></li>
              <li className="rounded-xl bg-white/10 px-4 py-3"><span className="text-[#f5b8b3]">3</span> <T en="anyone recomputes and compares" pt="qualquer pessoa recalcula e compara" /></li>
            </ol>
          </div>
        </section>

        {/* What stays out */}
        <section className="mx-auto grid w-full max-w-5xl gap-8 px-6 py-16 md:grid-cols-[1fr_1.6fr]">
          <h2 className="text-3xl font-semibold"><T en="What stays out, on purpose" pt="O que fica de fora, de propósito" /></h2>
          <ul className="flex flex-col gap-3">
            {OUT.map(([en, pt]) => (
              <li key={en} className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
                <span><T en={en} pt={pt} /></span>
              </li>
            ))}
          </ul>
        </section>

        <div className="mx-auto w-full max-w-5xl px-6 pb-16">
          <PartnerBlock />
        </div>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        <T en="Not investment advice. DAMMA checks factual claims against public data only." pt="Não é recomendação de investimento. A DAMMA checa afirmações factuais só com dados públicos." />{" "}
        <a href="https://www.coingecko.com" className="underline"><T en="Data provided by CoinGecko" pt="Dados fornecidos pela CoinGecko" /></a>
      </footer>
    </div>
  );
}
