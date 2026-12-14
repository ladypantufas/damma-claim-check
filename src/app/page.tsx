// Home: DAMMA Wallet shell. Features arrive in later stages.

import Link from "next/link";
import { DammaLogo } from "@/components/DammaLogo";
import { LangSwitch, T } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";
import { Suspense } from "react";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import { headline } from "@/lib/report/view";
import { reportTitle } from "@/lib/history";
import DammaSeal from "@/components/DammaSeal";

const sections = [
  {
    title: ["Open the demo wallet", "Abrir a carteira demo"],
    body: ["A demo wallet with a News tab of real public content. Reply @damma to any of it and get a report you can verify on Solana.", "Uma carteira demo com uma aba News de conteúdos públicos reais. Responda @damma em qualquer conteúdo e receba um laudo que pode ser conferido na Solana."],
    href: "/wallet",
  },
  {
    title: ["Check content", "Checar conteúdo"],
    body: ["Paste a link or any content you saw. Check the content alone, or the content and its authors, and get a report.", "Cole um link ou qualquer conteúdo que você viu. Cheque só o conteúdo, ou o conteúdo e os autores, e receba um laudo."],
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

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-accent-soft p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold"><T en="See it working" pt="Veja funcionando" /></h2>
            <p className="text-sm text-ink-soft">
              <T en="Real CoinDesk content: 5 of 8 market numbers match CoinGecko. Its report is registered on Solana devnet." pt="Um conteúdo real da CoinDesk: 5 de 8 números de mercado batem com a CoinGecko. O laudo está registrado na devnet da Solana." />
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white">
              <T en="Example report" pt="Laudo de exemplo" />
            </Link>
            <Link href={`/verify?id=${EXAMPLE_REPORT_ID}`} className="rounded-full border border-accent px-4 py-2 text-sm font-medium text-accent">
              <T en="Verify it on Solana" pt="Confira na Solana" />
            </Link>
          </div>
        </section>

        <Suspense fallback={null}>
          <InYourWallet />
        </Suspense>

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

// DAMMA inside a wallet's News tab (14/12/2026, Bianca): someone calls @damma in the comments and
// DAMMA answers with the result and its seal. The content and the result are the real example
// report; the reader's comment is an illustration and says so. Shown only here and in the demo wallet.
async function InYourWallet() {
  let stored = null;
  try {
    stored = await loadReport(EXAMPLE_REPORT_ID);
  } catch {
    return null; // no database: the home still works without the showcase
  }
  if (!stored || isPostReport(stored.report)) return null;
  const r = stored.report;
  let source = "";
  try {
    source = r.input.article_url ? new URL(r.input.article_url).hostname.replace(/^www\./, "") : "";
  } catch {}
  const h = headline(r);
  return (
    <section className="grid gap-6 rounded-3xl bg-petrol p-6 text-white sm:grid-cols-[1fr_1.1fr] sm:items-center">
      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold"><T en="DAMMA inside any wallet" pt="A DAMMA dentro de qualquer carteira" /></h2>
        <p className="text-sm text-white/75">
          <T
            en="In the News tab, anyone calls @damma in the comments. DAMMA answers with the result, and the content gets the DAMMA seal. The seal opens DAMMA, with the person's checks and reports."
            pt="Na aba News, qualquer pessoa chama @damma nos comentários. A DAMMA responde com o resultado, e o conteúdo ganha o selo DAMMA. O selo abre a DAMMA, com as checagens e os laudos da pessoa."
          />
        </p>
        <Link href="/wallet" className="w-fit rounded-full bg-white px-4 py-2 text-sm font-medium text-petrol"><T en="Try the demo wallet" pt="Testar a carteira demo" /></Link>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl bg-[#0b3337] p-4 text-sm">
        <p className="text-xs text-white/60">{source || "News"}</p>
        <p className="font-semibold leading-snug">{r.steps.step3_sources_and_authors.article_page?.title ?? reportTitle(r.input.article_url, r.input.text)}</p>
        <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
          <p className="text-xs">
            <span className="font-semibold">@leitora</span> <span className="text-white/50">(<T en="example comment" pt="comentário de exemplo" />)</span>
          </p>
          <p><span className="font-mono text-[#f5b8b3]">@damma</span> <T en="does this add up?" pt="isso confere?" /></p>
          <div className="flex flex-col gap-2 rounded-xl bg-paper p-3 text-foreground">
            <p className="text-xs font-semibold">DAMMA</p>
            <p>{h.text}.</p>
            <DammaSeal href={`/report/${EXAMPLE_REPORT_ID}`} />
          </div>
        </div>
      </div>
    </section>
  );
}
