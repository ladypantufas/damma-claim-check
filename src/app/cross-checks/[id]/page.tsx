// Extra cross-checks of one content (14/12/2026, Bianca): outside the official report. Computed on
// each visit from the stored input text and Banco Central open data; nothing is saved, hashed or
// registered on Solana, and the report page never reads it.

import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import { langOf } from "@/lib/report/view";
import { reportTitle } from "@/lib/history";
import { tr } from "@/lib/lang";
import { crossCheckBcb, type CrossResult } from "@/lib/crosscheck/bcb";

const TONE: Record<CrossResult["verdict"], string> = { consistent: "bg-ok-soft text-ok", diverges: "bg-warn-soft text-warn", inconclusive: "bg-line text-ink-soft" };

export default function CrossCheckPage(props: PageProps<"/cross-checks/[id]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-ink-soft">Loading... / Carregando...</p>}>
      <Body params={props.params} />
    </Suspense>
  );
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = await loadReport(id);
  if (!stored || isPostReport(stored.report)) notFound();
  const r = stored.report;
  const lang = langOf(r);
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const results = await crossCheckBcb(r.input.text, r.input.published_at ?? r.created_at, { lang });
  const label = (v: CrossResult["verdict"]) =>
    v === "consistent" ? t("Matches the official record", "Bate com o registro oficial") : v === "diverges" ? t("Differs from the official record", "Diverge do registro oficial") : t("Nothing to compare", "Sem registro para comparar");

  return (
    <div className="flex flex-1 flex-col">
      <main lang={lang === "pt" ? "pt-BR" : "en"} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <Link href="/cross-checks" className="text-sm text-ink-soft underline">{t("All cross-checks", "Todos os cruzamentos")}</Link>
          <h1 className="text-3xl font-semibold">{t("Cross-checks", "Cruzamentos")}</h1>
          <p className="font-medium">{reportTitle(r.input.article_url, r.input.text)}</p>
          <p className="rounded-xl bg-line px-4 py-2 text-sm text-ink-soft">
            {t(
              "Extra view, not part of the official report: not registered on Solana and it does not change the report. Data: Banco Central do Brasil, SGS.",
              "Visão extra, fora do laudo oficial: não é registrada na Solana e não muda o laudo. Dados: Banco Central do Brasil, SGS.",
            )}
          </p>
        </header>
        {results.length === 0 ? (
          <p className="rounded-2xl border border-line bg-card p-5 text-ink-soft">
            {t("This content has no IPCA or US dollar number with a clear period to compare.", "Este conteúdo não tem número de IPCA ou de dólar com período claro para comparar.")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {results.map((c, i) => (
              <li key={i} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5">
                <span className={`w-fit rounded-full px-3 py-0.5 text-sm font-medium ${TONE[c.verdict]}`}>{label(c.verdict)}</span>
                <blockquote className="border-l-4 border-accent pl-3 italic">{c.quote}</blockquote>
                <p className="text-sm">{c.detail}</p>
                <a href={c.series_url} className="w-fit text-xs text-ink-soft underline" target="_blank" rel="noreferrer">
                  {c.source}, {t("series", "série")} {c.series}
                </a>
              </li>
            ))}
          </ul>
        )}
        <Link href={`/report/${id}`} className="w-fit text-sm underline">{t("Open the official report", "Abrir o laudo oficial")}</Link>
      </main>
    </div>
  );
}
