// DAMMA landing page (14/12/2026): pinned hero with the light film, then a real report in
// numbers, why trust it, and the way into the product (/app).

import Link from "next/link";
import { HeroStory } from "@/components/site/HeroStory";
import { SiteFooter, SiteNav } from "@/components/site/SiteNav";
import { T } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";

// The showcase report, read from production on 14/12/2026 (/api/report/b477db0b…): CoinDesk
// Brasil, 12/12/2026, 8 market numbers checked, 5 confirmed, 3 inconclusive, 10 not checkable.
// If EXAMPLE_REPORT_ID changes, update these numbers and the hash.
const EXAMPLE = {
  hash: "d73c809e81ab4d90500851dc0063bc647d46b98745a011c569150700777fccd7",
  stats: [
    ["8", "market numbers checked", "números de mercado checados"],
    ["5", "match CoinGecko at publication time", "batem com a CoinGecko na hora da publicação"],
    ["3", "inconclusive, each with its reason", "inconclusivos, cada um com o motivo"],
    ["10", "opinions and forecasts, marked not checkable", "opiniões e previsões, marcadas como não checáveis"],
  ],
};

const PILLARS = [
  ["Integrity", "Was the text changed from the page it came from? Sentences out of context and conclusions without data are flagged.", "Integridade", "O texto foi alterado em relação à página de origem? Frases fora de contexto e conclusões sem dados são sinalizadas."],
  ["Sources and authors", "Who said it, and do they have an interest in it? Authors, cited sources and people quoted, by fixed rules.", "Fontes e autores", "Quem disse, e tem interesse no assunto? Autores, fontes citadas e pessoas mencionadas, por regras fixas."],
  ["Market data", "Every number is compared with CoinGecko, B3, Banco Central and SEC data from the time of publication.", "Dados de mercado", "Cada número é comparado com dados da CoinGecko, B3, Banco Central e SEC da hora da publicação."],
  ["On-chain record", "The report's SHA-256 goes on Solana. Anyone can recompute it and see that nothing changed.", "Registro on-chain", "O SHA-256 do laudo vai para a Solana. Qualquer pessoa recalcula e vê que nada mudou."],
];

export default function Landing() {
  return (
    <div id="top" className="flex flex-1 flex-col">
      <SiteNav />
      <main className="flex flex-1 flex-col">
        <HeroStory />

        {/* A real report, in numbers. */}
        <section className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 md:py-32">
          <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
            <div className="flex flex-col gap-4">
              <p className="eyebrow text-wine"><T en="A real report" pt="Um laudo real" /></p>
              <h2 className="display text-4xl md:text-5xl">
                <T en="One article. Every number, with its result." pt="Uma matéria. Cada número com seu resultado." />
              </h2>
              <p className="text-ink-soft">
                <T
                  en="A CoinDesk Brasil article on bitcoin, from 12 December 2026, checked by DAMMA and registered on Solana devnet."
                  pt="Uma matéria da CoinDesk Brasil sobre o bitcoin, de 12 de dezembro de 2026, checada pela DAMMA e registrada na devnet da Solana."
                />
              </p>
            </div>
            <div className="grid grid-cols-2 border-t border-l border-line">
              {EXAMPLE.stats.map(([n, en, pt]) => (
                <div key={en} className="flex flex-col gap-2 border-r border-b border-line p-6">
                  <span className="font-mono text-5xl tracking-tight md:text-6xl">{n}</span>
                  <span className="text-sm text-ink-soft"><T en={en} pt={pt} /></span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-4 border-y border-line py-6 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="eyebrow text-ink-soft">SHA-256</p>
              <p className="truncate font-mono text-sm">{EXAMPLE.hash}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="btn">
                <T en="Open the report" pt="Abrir o laudo" /> <span className="arrow" aria-hidden>↗</span>
              </Link>
              <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="btn btn-secondary">
                <T en="Verify it on Solana" pt="Conferir na Solana" /> <span className="arrow" aria-hidden>↗</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Why trust it. */}
        <section className="border-t border-line">
          <div className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 md:py-32">
            <p className="eyebrow text-wine"><T en="Why trust a report" pt="Por que confiar num laudo" /></p>
            <h2 className="display mt-4 max-w-3xl text-4xl md:text-5xl">
              <T en="Open method. Public data. A record no one can edit." pt="Método aberto. Dados públicos. Um registro que ninguém edita." />
            </h2>
            <ul className="mt-14 border-t border-line">
              {PILLARS.map(([title, body, titlePt, bodyPt], i) => (
                <li key={title} className="grid gap-2 border-b border-line py-6 md:grid-cols-[4rem_1fr_2fr] md:gap-6">
                  <span className="font-mono text-sm text-ink-soft">0{i + 1}</span>
                  <h3 className="text-xl font-medium"><T en={title} pt={titlePt} /></h3>
                  <p className="text-ink-soft"><T en={body} pt={bodyPt} /></p>
                </li>
              ))}
            </ul>
            <Link href="/how-it-works" className="btn btn-secondary mt-10">
              <T en="How a report is issued" pt="Como um laudo é emitido" /> <span className="arrow" aria-hidden>↗</span>
            </Link>
          </div>
        </section>

        {/* Final call. */}
        <section className="px-3 pb-3">
          <div className="mx-auto flex w-full flex-col items-start gap-8 rounded-3xl bg-petrol px-6 py-20 text-paper sm:px-12 md:py-28">
            <p className="eyebrow text-paper/60"><T en="Read it, doubted it?" pt="Leu e desconfiou?" /></p>
            <h2 className="display max-w-4xl text-5xl md:text-7xl">
              <T en="Check it before you act on it." pt="Cheque antes de agir." />
            </h2>
            <div className="flex flex-wrap gap-3">
              <Link href="/app" className="btn btn-light">
                <T en="Verify with DAMMA" pt="Verifique com a DAMMA" /> <span className="arrow" aria-hidden>↗</span>
              </Link>
              <Link href="/about" className="btn btn-secondary text-paper">
                <T en="About DAMMA" pt="Sobre a DAMMA" /> <span className="arrow" aria-hidden>↗</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
