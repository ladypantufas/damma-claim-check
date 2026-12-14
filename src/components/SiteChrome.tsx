// Public site header and footer (14/12/2026): petrol bands edge to edge, light logo, the DAMMA
// motto. Shared by the home and /about.

import Link from "next/link";
import { DammaLogo } from "@/components/DammaLogo";
import { LangSwitch, T } from "@/lib/i18n";

export function SiteHeader() {
  return (
    <header className="border-b border-white/10 bg-petrol text-cream">
      <div className="bg-clay/90 px-4 py-1.5 text-center text-xs font-medium text-petrol">
        <T en="Hackathon demo: Solana records go to devnet, the test network." pt="Demo do hackathon: os registros na Solana vão para a devnet, a rede de testes." />
      </div>
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5">
        <DammaLogo light className="h-9" />
        <nav className="flex flex-wrap items-center gap-5 text-sm">
          <Link href="/about" className="hover:text-white"><T en="What we deliver" pt="O que entregamos" /></Link>
          <Link href="/news" className="hover:text-white">News</Link>
          <Link href="/reports" className="hover:text-white"><T en="My reports" pt="Meus laudos" /></Link>
          <LangSwitch />
          <Link href="/damma" className="rounded-sm bg-wine px-4 py-2 font-medium text-cream hover:brightness-110">
            <T en="Check content" pt="Checar conteúdo" />
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function Motto({ words }: { words: [string, string][] }) {
  return (
    <div className="flex items-center gap-6">
      <span className="h-px w-16 bg-current opacity-40" aria-hidden />
      <p className="flex flex-col gap-2 font-display text-sm uppercase tracking-[0.45em]">
        {words.map(([en, pt]) => <span key={en} className="block"><T en={en} pt={pt} /></span>)}
      </p>
    </div>
  );
}

export const MOTTO: [string, string][] = [["Verify.", "Verifique."], ["Trust.", "Confie."], ["Decide.", "Decida."]];

export function SiteFooter() {
  return (
    <footer className="bg-petrol text-cream">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-8">
          <DammaLogo light className="h-9" />
          <div className="border-l border-white/20 pl-8">
            <Motto words={MOTTO} />
          </div>
        </div>
        <div className="flex flex-col gap-1 text-xs text-cream/70 md:text-right">
          <p><T en="Not investment advice. DAMMA checks factual claims against public data only." pt="Não é recomendação de investimento. A DAMMA checa afirmações factuais só com dados públicos." /></p>
          <p>
            <T en="Data provided by" pt="Dados fornecidos pela" />{" "}
            <a href="https://www.coingecko.com" target="_blank" rel="noopener noreferrer" className="underline">CoinGecko</a>.
          </p>
        </div>
      </div>
    </footer>
  );
}
