// Public report, page 2 (14/12/2026, Bianca): what stays outside the blocks. The report lists
// these statements so the reader knows they exist, but does not analyse them: statements outside
// every thematic block (by topic), factual statements with no official record, opinions and
// other statements that cannot be checked, blocks that did not run and the limitations.
// The method is never shown here.

import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import { DammaLogo } from "@/components/DammaLogo";
import { tr } from "@/lib/lang";
import { langOf, notCheckableLabel, outsideItems, topicLabel } from "@/lib/report/view";

const BLOCK: Record<string, [string, string]> = {
  news: ["FinaNews (crypto)", "FinaNews (cripto)"],
  br_market: ["FinaNews (Brazilian market)", "FinaNews (mercado brasileiro)"],
  journalistic: ["Journalistic", "Jornalístico"],
  reputational: ["Track record", "Histórico"],
  compliance: ["Compliance", "Compliance"],
};

export default function OutsidePage(props: PageProps<"/report/[id]/outside">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-ink-soft">Loading report... / Carregando laudo...</p>}>
      <OutsideBody params={props.params} />
    </Suspense>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <header className="flex flex-col gap-0.5 border-l-4 border-accent pl-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-sm text-ink-soft">{note}</p>}
      </header>
      {children}
    </section>
  );
}

async function OutsideBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = await loadReport(id);
  if (!stored) notFound();
  if (isPostReport(stored.report)) redirect(`/post?id=${id}`);
  const r = stored.report;
  const lang = langOf(r);
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const { outsideBlocks, noRecord, notCheckable } = outsideItems(r);
  const plan = r.steps.step4_blocks?.plan ?? {};
  const notRun = Object.entries(plan).filter(([, p]) => p && !p.run);
  const notInVersion = r.steps.step4_journalistic_block?.not_run ?? [];
  const s3 = r.steps.step3_sources_and_authors;

  const byTopic = new Map<string, string[]>();
  for (const i of outsideBlocks) {
    const key = i.topics[0] ?? "other";
    byTopic.set(key, [...(byTopic.get(key) ?? []), i.quote]);
  }

  return (
    <div className="flex flex-1 flex-col">
      <main lang={lang === "pt" ? "pt-BR" : "en"} className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-3">
          <DammaLogo />
          <Link href={`/report/${id}`} className="w-fit rounded-full border border-line bg-card px-4 py-1.5 text-sm">
            &larr; {t("Back to the result (page 1)", "Voltar ao resultado (página 1)")}
          </Link>
          <p className="font-mono text-xs uppercase tracking-wider text-accent">{t("DAMMA report · page 2 of 2", "Laudo DAMMA · página 2 de 2")}</p>
          <h1 className="text-3xl font-semibold">{t("Outside the blocks", "Fora dos blocos")}</h1>
          <p className="text-ink-soft">
            {t(
              "These statements are in the content, but this report does not analyse them. They are listed so you know they exist. Nothing here is called true or false.",
              "Estas afirmações estão no conteúdo, mas o laudo não as analisa. Elas aparecem aqui para você saber que existem. Nada aqui é chamado de verdadeiro ou falso.",
            )}
          </p>
        </header>

        {outsideBlocks.length > 0 && (
          <Group
            title={t(`Outside every thematic block (${outsideBlocks.length})`, `Fora de todo bloco temático (${outsideBlocks.length})`)}
            note={t("Subjects DAMMA does not check yet, grouped by topic. Topics are a hypothesis.", "Assuntos que a DAMMA ainda não checa, por tema. Os temas são hipótese.")}
          >
            {[...byTopic.entries()].map(([topic, quotes]) => (
              <div key={topic} className="flex flex-col gap-1 text-sm">
                <p className="font-medium text-accent">{topicLabel(topic, lang)} ({quotes.length})</p>
                <ul className="flex flex-col gap-1 pl-4">{quotes.map((q) => <li key={q} className="italic">&ldquo;{q}&rdquo;</li>)}</ul>
              </div>
            ))}
          </Group>
        )}

        {noRecord.length > 0 && (
          <Group
            title={t(`No official record found (${noRecord.length})`, `Sem registro oficial encontrado (${noRecord.length})`)}
            note={t("Factual statements we could not compare with an official record in this version.", "Afirmações factuais que não conseguimos comparar com um registro oficial nesta versão.")}
          >
            <ul className="flex flex-col gap-2 text-sm">
              {noRecord.map((f) => (
                <li key={f.id}>
                  <span className="italic">&ldquo;{f.quote}&rdquo;</span>
                  <span className="block pl-4 text-ink-soft">{t("Source in the content", "Fonte no conteúdo")}: {f.source_in_text ?? t("none given", "nenhuma")}</span>
                </li>
              ))}
            </ul>
          </Group>
        )}

        {notCheckable.length > 0 && (
          <Group
            title={t(`Opinions and statements that cannot be checked (${notCheckable.length})`, `Opiniões e afirmações não checáveis (${notCheckable.length})`)}
            note={t("Opinions, predictions and statements with nothing to compare with data. Never rated.", "Opiniões, previsões e afirmações sem dado para comparar. Nunca recebem nota.")}
          >
            <ul className="flex flex-col gap-2 text-sm">
              {notCheckable.map((n) => (
                <li key={n.quote}>
                  <span className="mr-2 rounded-full bg-line px-2 py-0.5 text-xs text-ink-soft">{notCheckableLabel(n.reason, lang)}</span>
                  <span className="italic">&ldquo;{n.quote}&rdquo;</span>
                </li>
              ))}
            </ul>
          </Group>
        )}

        {outsideBlocks.length + noRecord.length + notCheckable.length === 0 && (
          <p className="rounded-2xl border border-line bg-card p-5 text-sm text-ink-soft">
            {t("Nothing in this content stayed outside the blocks.", "Nada neste conteúdo ficou fora dos blocos.")}
          </p>
        )}

        {(notRun.length > 0 || notInVersion.length > 0) && (
          <Group title={t("What did not run", "O que não rodou")}>
            <ul className="flex flex-col gap-1 text-sm text-ink-soft">
              {notRun.map(([b, p]) => (
                <li key={b}>
                  <span className="font-medium text-foreground">{BLOCK[b] ? tr(lang, ...BLOCK[b]) : b}:</span> {p.reason}.
                </li>
              ))}
              {notInVersion.map((x) => (
                <li key={x.rule}>
                  <span className="font-medium text-foreground">{x.name}:</span> {t("not in this version.", "fora desta versão.")}
                </li>
              ))}
            </ul>
          </Group>
        )}

        <Group title={t("Limitations", "Limitações")}>
          <ul className="list-disc pl-5 text-sm">{r.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </Group>

        <details className="rounded-2xl border border-line bg-card p-5">
          <summary className="cursor-pointer font-medium">{t("Content checked", "Conteúdo checado")}</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm">{r.input.text}</p>
          {r.input.article_url && (
            <p className="mt-2 break-all text-sm">
              Link: {r.input.article_url}
              {r.input.text_source === "link" ? t(" (text read from this page)", " (texto lido desta página)") : t(" (text pasted by the person)", " (texto colado pela pessoa)")}
            </p>
          )}
          {s3.article_page && (
            <p className="mt-2 text-sm text-ink-soft">
              {t("Author(s) declared by the page", "Autor(es) declarado(s) pela página")}: {s3.article_page.authors.join(", ") || t("not declared", "não declarado")}
            </p>
          )}
        </details>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {r.disclaimer}{" "}
        <a href="https://www.coingecko.com" className="underline">{t("Data provided by CoinGecko", "Dados fornecidos pela CoinGecko")}</a>
      </footer>
    </div>
  );
}
