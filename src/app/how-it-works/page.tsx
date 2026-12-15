// How it works (14/12/2026): the journey from a pasted link to a report anyone can verify.
// Steps follow the README ("How a report is built"); keep both in step when the method changes.

import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/site/SiteNav";
import { T } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";

const JOURNEY = [
  ["You bring the content", "Paste a link, an article or a post. Or reply @damma to a post inside the demo wallet.", "Você traz o conteúdo", "Cole um link, uma matéria ou um post. Ou responda @damma num post dentro da carteira demo."],
  ["Reading and extraction", "The article body is separated from the page. Two language models list the market claims in parallel, and every claim must quote the text: anything not in it is dropped.", "Leitura e extração", "O corpo da matéria é separado da página. Dois modelos de linguagem listam as afirmações de mercado em paralelo, e toda afirmação precisa citar o texto: o que não está nele é descartado."],
  ["Alterations and context", "Pasted text against the page at the link, sentences that may come from another context, conclusions stated as fact without data, old texts and rules no longer in force.", "Alterações e contexto", "Texto colado contra a página do link, frases que podem vir de outro contexto, conclusões ditas como fato sem dados, textos antigos e normas fora de vigor."],
  ["Sources and authors", "Author against the token's official account, sources cited, conflict-of-interest phrases, people quoted and interested sources.", "Fontes e autores", "Autor contra a conta oficial do token, fontes citadas, frases de conflito de interesse, pessoas citadas e fontes interessadas."],
  ["Cross-check with market data", "Each number is compared with data from the time of publication: CoinGecko for crypto, brapi.dev, Banco Central and Tesouro Direto for Brazil, SEC EDGAR for US insider trades.", "Cruzamento com dados de mercado", "Cada número é comparado com dados da hora da publicação: CoinGecko para cripto, brapi.dev, Banco Central e Tesouro Direto para o Brasil, SEC EDGAR para operações de insiders nos EUA."],
  ["The report", "A public report in the language of the content, organized by block, with what stayed outside and the limitations on a second page.", "O laudo", "Um laudo público no idioma do conteúdo, organizado por bloco, com o que ficou de fora e as limitações numa segunda página."],
  ["Registration on Solana", "The SHA-256 of the report goes on Solana devnet in an SPL Memo.", "Registro na Solana", "O SHA-256 do laudo vai para a devnet da Solana num SPL Memo."],
  ["Anyone verifies", "The verify page reads the transaction straight from Solana, recomputes the hash in the browser and compares.", "Qualquer pessoa confere", "A página de conferência lê a transação direto da Solana, recalcula o hash no navegador e compara."],
];

// Blocks as the report shows them (Journalistic, Finews, Compliance). Text from the team's /about of 15/12/2026.
const BLOCKS: { name: [string, string]; asks: [string, string]; sources: string }[] = [
  {
    name: ["Journalistic", "Jornalístico"],
    asks: ["Which facts does the content state, and what source does it give for each? Facts with an official record are compared with it.", "Quais fatos o conteúdo afirma e que fonte dá para cada um? Fatos com registro oficial são comparados com ele."],
    sources: "Banco Central do Brasil · CVM",
  },
  {
    name: ["Finews", "Finews"],
    asks: ["Do the market numbers match public data at the time of publication?", "Os números de mercado batem com os dados públicos na hora da publicação?"],
    sources: "CoinGecko · DefiLlama · brapi.dev · Banco Central do Brasil · Tesouro Direto · SEC EDGAR",
  },
  {
    name: ["Compliance", "Compliance"],
    asks: ["Who is speaking, with what interest, and is there promotional language or a buy or sell call? Context, never a verdict about a person.", "Quem fala, com que interesse, e há linguagem promocional ou chamada de compra ou venda? Contexto, nunca um veredito sobre uma pessoa."],
    sources: "CVM",
  },
];

const VERDICTS = [
  ["Confirmed", "Matches the data within the tolerance.", "Confirmado", "Bate com os dados dentro da tolerância."],
  ["Overstated / inaccurate", "Goes beyond the data, or does not match it.", "Exagerado / impreciso", "Vai além dos dados, ou não bate com eles."],
  ["Differs from the cited source", "The text names its own source; the report shows what diverges.", "Diverge da fonte citada", "O texto cita a própria fonte; o laudo mostra o que diverge."],
  ["Inconclusive", "Not enough data close to the publication time, always with the reason.", "Inconclusivo", "Faltam dados perto da hora da publicação, sempre com o motivo."],
  ["Not checkable", "Opinion, forecast, derivatives, ETF flows, price-level analysis.", "Não checável", "Opinião, previsão, derivativos, fluxo de ETF, análise de níveis de preço."],
];

export default function HowItWorks() {
  return (
    <div id="top" className="flex flex-1 flex-col">
      <SiteNav />
      <main className="flex flex-1 flex-col">
        <section className="mx-auto w-full max-w-7xl px-4 pt-16 pb-20 sm:px-6 md:pt-24 md:pb-28">
          <p className="eyebrow text-wine"><T en="How it works" pt="Como funciona" /></p>
          <h1 className="display mt-5 max-w-5xl text-5xl md:text-8xl">
            <T en="From a link to a record anyone can check." pt="De um link a um registro que qualquer pessoa confere." />
          </h1>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_2fr] md:py-28">
            <div className="md:sticky md:top-[calc(var(--nav-h)+2rem)] md:self-start">
              <p className="eyebrow text-ink-soft"><T en="The journey" pt="A jornada" /></p>
              <p className="mt-4 text-ink-soft"><T en="Eight steps, in this order, for every report." pt="Oito etapas, nesta ordem, em todo laudo." /></p>
            </div>
            <ol className="border-t border-line">
              {JOURNEY.map(([title, body, titlePt, bodyPt], i) => (
                <li key={title} className="grid grid-cols-[3rem_1fr] gap-4 border-b border-line py-7">
                  <span className="font-mono text-sm text-wine">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <h2 className="text-xl font-medium"><T en={title} pt={titlePt} /></h2>
                    <p className="mt-2 text-ink-soft"><T en={body} pt={bodyPt} /></p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 md:py-28">
            <p className="eyebrow text-wine"><T en="Thematic blocks" pt="Blocos temáticos" /></p>
            <h2 className="display mt-4 max-w-3xl text-4xl md:text-5xl">
              <T en="Three blocks, one report." pt="Três blocos, um laudo." />
            </h2>
            <div className="mt-12 grid border-t border-l border-line md:grid-cols-3">
              {BLOCKS.map((b) => (
                <div key={b.name[0]} className="flex flex-col gap-3 border-r border-b border-line p-6 md:p-8">
                  <h3 className="text-xl font-medium text-wine"><T en={b.name[0]} pt={b.name[1]} /></h3>
                  <p className="text-ink-soft"><T en={b.asks[0]} pt={b.asks[1]} /></p>
                  {b.sources && <p className="eyebrow mt-auto pt-4 text-ink-soft"><T en="Public data" pt="Dados públicos" />: {b.sources}</p>}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_2fr] md:py-28">
            <p className="eyebrow text-ink-soft"><T en="What a result means" pt="O que cada resultado quer dizer" /></p>
            <dl className="border-t border-line">
              {VERDICTS.map(([title, body, titlePt, bodyPt]) => (
                <div key={title} className="grid gap-2 border-b border-line py-5 md:grid-cols-[1fr_2fr]">
                  <dt className="font-medium"><T en={title} pt={titlePt} /></dt>
                  <dd className="text-ink-soft"><T en={body} pt={bodyPt} /></dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_2fr] md:py-28">
            <div>
              <p className="eyebrow text-ink-soft"><T en="For wallets and apps" pt="Para carteiras e apps" /></p>
              <p className="mt-4 text-ink-soft"><T en="The demo wallet calls the same public routes any wallet can call." pt="A carteira demo chama as mesmas rotas públicas que qualquer carteira pode chamar." /></p>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-film p-6 font-mono text-sm text-paper">{`POST /api/post    { "text": "...", "author_handle": "..." }
POST /api/article { "url": "https://..." }  → /api/extract → /api/report`}</pre>
          </div>
        </section>

        <section className="px-3 pb-3">
          <div className="flex flex-col items-start gap-8 rounded-3xl bg-petrol px-6 py-20 text-paper sm:px-12 md:py-24">
            <h2 className="display max-w-3xl text-4xl md:text-6xl"><T en="See one, then make yours." pt="Veja um, depois faça o seu." /></h2>
            <div className="flex flex-wrap gap-3">
              <Link href="/app" className="btn btn-light"><T en="Verify with DAMMA" pt="Verifique com a DAMMA" /> <span className="arrow" aria-hidden>↗</span></Link>
              <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="btn btn-secondary text-paper"><T en="See a real report" pt="Ver um laudo real" /> <span className="arrow" aria-hidden>↗</span></Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
