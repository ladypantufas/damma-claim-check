"use client";

// Public site bar (14/12/2026): About, How it works, Verify with DAMMA. Thin line under it,
// captions in uppercase, one dark button into the product.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LangSwitch, useLang } from "@/lib/i18n";

export const LINKS = [
  { href: "/about", label: ["About", "Sobre"] },
  { href: "/how-it-works", label: ["How it works", "Como funciona"] },
  { href: "/app", label: ["Verify with DAMMA", "Verifique com a DAMMA"] },
] as const;

export function SiteNav() {
  const path = usePathname();
  const { t } = useLang();
  return (
    <header className="sticky top-0 z-50 h-(--nav-h) border-b border-line bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="DAMMA" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/damma-logo.svg" alt="DAMMA" className="h-8 w-auto" />
        </Link>
        <nav aria-label={t("Main", "Principal")} className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? "page" : undefined}
              className={`eyebrow transition-colors hover:text-wine ${path === l.href ? "text-wine" : "text-foreground"}`}
            >
              {t(l.label[0], l.label[1])}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <LangSwitch />
          <Link href="/damma" className="btn min-h-10! py-2! text-xs!">
            {t("Open app", "Abrir app")} <span className="arrow" aria-hidden>↗</span>
          </Link>
        </div>
      </div>
      {/* Small screens: the three tabs in a row under the bar. */}
      <nav aria-label={t("Main", "Principal")} className="flex h-9 items-center justify-center gap-5 border-t border-line px-4 md:hidden">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={`eyebrow text-[0.65rem]! ${path === l.href ? "text-wine" : ""}`}>
            {t(l.label[0], l.label[1])}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const { t } = useLang();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[2fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/damma-logo.svg" alt="DAMMA" className="h-8 w-fit" />
          <p className="max-w-sm text-sm text-ink-soft">
            {t(
              "Not investment advice. A DAMMA report verifies factual claims against market data only.",
              "Não é recomendação de investimento. O laudo da DAMMA checa afirmações factuais só com dados de mercado.",
            )}
          </p>
          <p className="text-sm text-ink-soft">
            {t("Data provided by", "Dados fornecidos pela")}{" "}
            <a href="https://www.coingecko.com" target="_blank" rel="noopener noreferrer" className="underline">CoinGecko</a>.
            {" "}{t("Reports registered on Solana devnet.", "Laudos registrados na devnet da Solana.")}
          </p>
        </div>
        <div className="flex flex-col gap-3 text-sm">
          <p className="eyebrow text-ink-soft">DAMMA</p>
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-wine">{t(l.label[0], l.label[1])}</Link>
          ))}
        </div>
        <div className="flex flex-col gap-3 text-sm">
          <p className="eyebrow text-ink-soft">{t("Resources", "Recursos")}</p>
          <Link href="/verify" className="hover:text-wine">{t("Verify a report on Solana", "Conferir um laudo na Solana")}</Link>
          <Link href="/reports" className="hover:text-wine">{t("My reports", "Meus laudos")}</Link>
          <a href="https://github.com/ladypantufas/damma-claim-check" target="_blank" rel="noopener noreferrer" className="hover:text-wine">GitHub ↗</a>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-7xl justify-between border-t border-line px-4 py-4 text-xs text-ink-soft sm:px-6">
        <span>© 2026 DAMMA</span>
        <a href="#top" className="hover:text-wine">{t("Back to top", "Voltar ao topo")} ↑</a>
      </div>
    </footer>
  );
}
