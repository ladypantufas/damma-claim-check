"use client";

// My reports: every report opened in this browser. No login in the demo, so the list lives
// in this browser only (it is not sent to DAMMA and does not follow you to another device).

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { DammaLogo } from "@/components/DammaLogo";
import { useLang } from "@/lib/i18n";
import { forgetAll, historySnapshot, parseHistory, reportHref, subscribeHistory } from "@/lib/history";

export default function ReportsPage() {
  // null on the server: the list only exists in the browser.
  const raw = useSyncExternalStore(subscribeHistory, historySnapshot, () => null);
  const { t } = useLang();
  const items = useMemo(() => (raw === null ? null : parseHistory(raw)), [raw]);

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <h1 className="text-3xl font-semibold">{t("My reports", "Meus laudos")}</h1>
          <p className="text-ink-soft">{t("Reports you opened in this browser, newest first. The list stays on this device only.", "Laudos abertos neste navegador, do mais recente ao mais antigo. A lista fica só neste aparelho.")}</p>
        </header>

        {items === null ? null : items.length === 0 ? (
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
            <p className="text-ink-soft">{t("No reports yet.", "Nenhum laudo ainda.")}</p>
            <div className="flex flex-wrap gap-3 text-sm">
              <Link href="/damma" className="rounded-full bg-accent px-4 py-1.5 font-medium text-white">{t("New check", "Nova checagem")}</Link>
            </div>
          </section>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {items.map((e) => (
                <li key={e.id}>
                  <Link href={reportHref(e)} className="flex flex-col gap-1 rounded-2xl border border-line bg-card p-4 hover:border-accent">
                    <span className="w-fit rounded-full bg-line px-2 py-0.5 font-mono text-xs text-ink-soft">{e.kind === "post" ? "Post" : t("Text", "Texto")}</span>
                    <span className="font-medium">{e.title}</span>
                    <span className="font-mono text-xs text-ink-soft">{t("Checked", "Checado em")} {e.checked_at.slice(0, 16).replace("T", " ")} UTC</span>
                  </Link>
                </li>
              ))}
            </ul>
            <button onClick={forgetAll} className="w-fit text-sm text-ink-soft underline">{t("Clear this list", "Limpar esta lista")}</button>
          </>
        )}
      </main>
    </div>
  );
}
