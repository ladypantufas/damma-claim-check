"use client";

// DAMMA account shell (14/12/2026): a side menu around every DAMMA page a wallet user reaches.
// No login: the account is the DAMMA Wallet that already lives in this browser.
// Layout inspired by the DAMMA identity board (dark side bar, paper work area); code written for this hackathon.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, createContext, useSyncExternalStore } from "react";
import { Keypair } from "@solana/web3.js";
import { LangSwitch, useLang } from "@/lib/i18n";

const WALLET_KEY = "damma-wallet-devnet"; // same key as the demo wallet and the registration panel

function walletAddress(): string | null {
  try {
    const saved = localStorage.getItem(WALLET_KEY);
    return saved ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved) as number[])).publicKey.toBase58() : null;
  } catch {
    return null;
  }
}

/** True inside the account: pages then skip their own logo, the side bar already shows it. */
export const InAccount = createContext(false);

const noop = () => () => {};
let cached: string | null | undefined;
const snapshot = () => (cached === undefined ? (cached = walletAddress()) : cached);

const MENU = [
  { href: "/damma", label: ["New check", "Nova checagem"], match: (p: string) => p === "/damma" || p === "/check" || p === "/post" },
  { href: "/news", label: ["News", "News"], match: (p: string) => p === "/news" },
  { href: "/reports", label: ["My reports", "Meus laudos"], match: (p: string) => p === "/reports" || p.startsWith("/report/") },
  { href: "/cross-checks", label: ["Cross-checks", "Cruzamentos"], match: (p: string) => p.startsWith("/cross-checks") },
  { href: "/damma/how", label: ["How DAMMA checks", "Como a DAMMA checa"], match: (p: string) => p === "/damma/how" },
];

export default function AccountShell({ children }: { children: React.ReactNode }) {
  const address = useSyncExternalStore(noop, snapshot, () => null);
  const { t } = useLang();

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-6 bg-petrol px-5 py-6 text-paper md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0">
        <Link href="/damma" aria-label="DAMMA account">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/damma-logo-light.svg" alt="DAMMA" className="h-9 w-auto" />
        </Link>
        <LangSwitch className="w-fit text-paper" />
        <Suspense fallback={<Menu path="" />}>
          <ActiveMenu />
        </Suspense>
        <div className="mt-auto hidden flex-col gap-3 text-xs text-paper/70 md:flex">
          <p className="tracking-[0.35em] uppercase">{t("Verify. Trust. Decide.", "Verifique. Confie. Decida.")}</p>
          <p>
            {t("Account", "Conta")}: DAMMA Wallet{" "}
            <span className="font-mono text-paper">{address ? `${address.slice(0, 4)}…${address.slice(-4)}` : t("not created yet", "ainda não criada")}</span>
          </p>
          <Link href="/" className="underline">{t("DAMMA home", "Início da DAMMA")}</Link>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <InAccount.Provider value={true}>{children}</InAccount.Provider>
      </div>
    </div>
  );
}

function ActiveMenu() {
  return <Menu path={usePathname()} />;
}

function Menu({ path }: { path: string }) {
  const { t } = useLang();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {MENU.map((m) => (
        <Link
          key={m.href}
          href={m.href}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${m.match(path) ? "bg-paper font-semibold text-petrol" : "text-paper/80 hover:bg-white/10"}`}
        >
          {t(m.label[0], m.label[1])}
        </Link>
      ))}
    </nav>
  );
}
