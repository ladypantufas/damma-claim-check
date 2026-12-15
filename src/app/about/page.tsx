// About DAMMA (14/12/2026). DRAFT for the team to review: written from the README and the
// "How DAMMA checks" page. Company facts (who is behind DAMMA, where, since when) still to be
// added by the team; nothing here was invented about them.

import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/site/SiteNav";
import { T } from "@/lib/i18n";

// What stays out of a report, on purpose. Text from the team's /about of 15/12/2026.
const OUT: [string, string][] = [
  ["Opinions and predictions are listed, never rated.", "Opiniões e previsões são listadas, nunca avaliadas."],
  ["Statements outside the blocks are counted and shown on page 2, not analysed.", "Afirmações fora dos blocos são contadas e mostradas na página 2, sem análise."],
  ["Content fetched in English stays in English, so nothing is lost in translation.", "O que é buscado em inglês fica em inglês, para nada se perder na tradução."],
  ["Nobody connects a wallet to DAMMA.", "Ninguém conecta a própria carteira à DAMMA."],
  ["It is not investment advice.", "Não é recomendação de investimento."],
  ["It is not an AI detector. AI-generated text is not detected yet.", "Não é detector de IA. Texto gerado por IA ainda não é detectado."],
];

const VALUES = [
  ["Verifiable by anyone", "A report is not a promise. Its SHA-256 is on Solana, and anyone can recompute it and see the report was never changed, without trusting DAMMA.", "Verificável por qualquer pessoa", "Um laudo não é uma promessa. O SHA-256 dele está na Solana, e qualquer pessoa recalcula e vê que ele nunca foi alterado, sem precisar confiar na DAMMA."],
  ["Facts, not opinions", "DAMMA checks factual claims against public data. Opinions and forecasts are listed as not checkable, never scored.", "Fatos, não opiniões", "A DAMMA checa afirmações factuais com dados públicos. Opiniões e previsões aparecem como não checáveis, nunca recebem nota."],
  ["The same method every time", "Fixed rules and tolerances, the data of the moment the text was published, and every unchecked number shown as such.", "O mesmo método sempre", "Regras e tolerâncias fixas, dados do momento em que o texto foi publicado, e todo número não checado mostrado como tal."],
  ["Where people read", "A link that opens in any wallet or app. Reply @damma to a post and the report comes back.", "Onde as pessoas leem", "Um link que abre em qualquer carteira ou app. Responda @damma num post e o laudo volta."],
];

export default function About() {
  return (
    <div id="top" className="flex flex-1 flex-col">
      <SiteNav />
      <main className="flex flex-1 flex-col">
        <section className="mx-auto w-full max-w-7xl px-4 pt-16 pb-20 sm:px-6 md:pt-24 md:pb-28">
          <p className="eyebrow text-wine"><T en="About" pt="Sobre" /></p>
          <h1 className="display mt-5 max-w-5xl text-5xl md:text-8xl">
            <T en="Truth has provenance." pt="A verdade tem procedência." />
          </h1>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_2fr] md:py-28">
            <p className="eyebrow text-ink-soft"><T en="What DAMMA is" pt="O que é a DAMMA" /></p>
            <div className="flex flex-col gap-6 text-xl leading-relaxed md:text-2xl">
              <p>
                <T
                  en="DAMMA is a verified news layer for the market. It reads an article or a post, checks every market number in it against public data at the time it was published, and issues a public report anchored on Solana."
                  pt="A DAMMA é uma camada de notícias verificadas para o mercado. Ela lê uma matéria ou um post, checa cada número de mercado com dados públicos da hora da publicação e emite um laudo público ancorado na Solana."
                />
              </p>
              <p className="text-ink-soft">
                <T
                  en="Prices, market caps, volumes, rates and insider trades move decisions. They also travel fast, often without anyone checking them. DAMMA gives each one a source and a result."
                  pt="Preços, valor de mercado, volume, taxas e operações de insiders movem decisões. E circulam rápido, muitas vezes sem ninguém conferir. A DAMMA dá a cada número uma fonte e um resultado."
                />
              </p>
            </div>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 md:py-28">
            <p className="eyebrow text-wine"><T en="What we stand for" pt="No que a gente acredita" /></p>
            <div className="mt-12 grid border-t border-l border-line md:grid-cols-2">
              {VALUES.map(([title, body, titlePt, bodyPt], i) => (
                <div key={title} className="flex flex-col gap-3 border-r border-b border-line p-6 md:p-10">
                  <span className="font-mono text-sm text-ink-soft">0{i + 1}</span>
                  <h2 className="text-2xl font-medium"><T en={title} pt={titlePt} /></h2>
                  <p className="text-ink-soft"><T en={body} pt={bodyPt} /></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_2fr] md:py-28">
            <p className="eyebrow text-ink-soft"><T en="What stays out, on purpose" pt="O que fica de fora, de propósito" /></p>
            <ul className="flex flex-col border-t border-line text-lg">
              {OUT.map(([en, pt]) => (
                <li key={en} className="border-b border-line py-5"><T en={en} pt={pt} /></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-end md:justify-between md:py-28">
            <div className="max-w-2xl">
              <p className="eyebrow text-ink-soft"><T en="Where we are" pt="Onde estamos" /></p>
              <p className="mt-4 text-xl">
                <T
                  en="Built for the Long Tail: CoinGecko API Hackathon on Solana, from 1 December 2026. Reports are registered on Solana devnet."
                  pt="Construída para o Long Tail: CoinGecko API Hackathon on Solana, a partir de 1º de dezembro de 2026. Os laudos são registrados na devnet da Solana."
                />
              </p>
            </div>
            <Link href="/how-it-works" className="btn shrink-0">
              <T en="How it works" pt="Como funciona" /> <span className="arrow" aria-hidden>↗</span>
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
