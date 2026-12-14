"use client";

// Extra cross-checks (14/12/2026, Bianca): a tab of its own in the side menu, outside the official
// report. Lists the article reports opened in this browser; each one opens its cross-checks.

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { useLang } from "@/lib/i18n";
import { historySnapshot, parseHistory, subscribeHistory } from "@/lib/history";

export default function CrossChecksPage() {
  const raw = useSyncExternalStore(subscribeHistory, historySnapshot, () => null);
  const { t } = useLang();
  const items = useMemo(() => (raw === null ? null : parseHistory(raw).filter((e) => e.kind === "article")), [raw]);

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold">{t("Cross-checks", "Cruzamentos")}</h1>
          <p className="text-ink-soft">
            {t(
              "Extra comparisons with Banco Central official data (IPCA and the US dollar). They are not part of the official report and are not registered on Solana.",
              "Comparações extras com dados oficiais do Banco Central (IPCA e dólar). Não fazem parte do laudo oficial e não são registradas na Solana.",
            )}
          </p>
        </header>
        {items === null ? null : items.length === 0 ? (
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <p className="text-ink-soft">{t("No reports opened in this browser yet.", "Nenhum laudo aberto neste navegador ainda.")}</p>
            <Link href="/damma" className="w-fit rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-white">{t("New check", "Nova checagem")}</Link>
          </section>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((e) => (
              <li key={e.id}>
                <Link href={`/cross-checks/${encodeURIComponent(e.id)}`} className="flex flex-col gap-1 rounded-2xl border border-line bg-card p-4 hover:border-accent">
                  <span className="font-medium">{e.title}</span>
                  <span className="font-mono text-xs text-ink-soft">{t("Checked", "Checado em")} {e.checked_at.slice(0, 16).replace("T", " ")} UTC</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
