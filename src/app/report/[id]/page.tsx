// Public report, page 1 (14/12/2026, Bianca): the result for the final reader, in the language
// of the content. It opens with the coverage line, then the result, what to keep in mind and the
// three blocks (Journalistic, Finews, Compliance). What stays outside the blocks goes to
// page 2 (/report/{id}/outside). The method is never shown here.
// Presentation only: everything shown is derived from the stored report JSON.

import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import { divergenceText } from "@/lib/market-br/check";
import RegisterPanel from "@/components/RegisterPanel";
import CopyResult from "@/components/CopyResult";
import DammaSeal from "@/components/DammaSeal";
import { DammaLogo } from "@/components/DammaLogo";
import ReportNav from "@/components/ReportNav";
import Fold from "@/components/Fold";
import { reportTitle } from "@/lib/history";
import { tr } from "@/lib/lang";
import {
  type Tone, langOf, verdictLabel, factLabel, calcLabel, complianceTone, complianceResult,
  headline, keepInMind, outsideCount, when, investmentItems,
} from "@/lib/report/view";

type CheckedClaim = import("@/lib/check/engine").CheckedClaim;
type Lang = ReturnType<typeof langOf>;

const TONE: Record<Tone, string> = { ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", neutral: "bg-line text-ink-soft" };
const Badge = ({ label, tone }: { label: string; tone: Tone }) => (
  <span className={`w-fit rounded-full px-3 py-0.5 text-sm font-medium ${TONE[tone]}`}>{label}</span>
);

const METRIC: Record<string, [string, string]> = {
  price_change_pct: ["price change", "variação de preço"],
  volume_24h: ["trading volume", "volume negociado"],
  market_cap: ["market cap", "valor de mercado"],
  price: ["price", "preço"],
};

const fmt = (v: number | null | undefined, unit: string, lang: Lang) =>
  v === null || v === undefined
    ? "n/d"
    : unit === "percent"
      ? `${Number(v.toFixed(2)).toLocaleString(lang === "pt" ? "pt-BR" : "en-US")}%`
      : `US$ ${v >= 1000 ? v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 0 }) : Number(v.toPrecision(4)).toLocaleString(lang === "pt" ? "pt-BR" : "en-US")}`;

function cvmLabel(r: import("@/lib/compliance/authors").CvmLookup, lang: Lang): { label: string; tone: "neutral" } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  if (r === "registered_active") return { label: t("Name in the CVM consultant registry", "Nome no cadastro de consultores da CVM"), tone: "neutral" };
  if (r === "registered_inactive") return { label: t("Name in the CVM registry, inactive", "Nome no cadastro da CVM, inativo"), tone: "neutral" };
  if (r === "not_found") return { label: t("Not in the CVM consultant registry", "Fora do cadastro de consultores da CVM"), tone: "neutral" };
  return { label: t("CVM registry not read", "Cadastro da CVM não lido"), tone: "neutral" };
}

function officialLabel(v: import("@/lib/official/search").OfficialVerdict | null, lang: Lang): { label: string; tone: Tone } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  if (v === "matches") return { label: t("Official record matches", "Registro oficial confere"), tone: "ok" };
  if (v === "differs") return { label: t("Official record differs", "Registro oficial diverge"), tone: "warn" };
  if (v === "not_found") return { label: t("Investment, no official record found", "Investimento, sem registro oficial encontrado"), tone: "neutral" };
  return { label: t("Investment, not checked", "Investimento, não conferido"), tone: "neutral" };
}

type Item = { tone: Tone; key: string; node: React.ReactNode };
const RANK: Record<Tone, number> = { warn: 0, neutral: 1, ok: 2 };
const worst = (...ts: Tone[]): Tone => ts.reduce((a, b) => (RANK[b] < RANK[a] ? b : a), "ok" as Tone);

// Blocks start closed with a one-line summary; items inside go from the highest risk to the
// lowest (15/12/2026, Bianca). The sort is stable, so the original order holds within a tone.
function Block({ id, name, subtitle, ran, items, lang, before, after }: {
  id: string; name: string; subtitle: string; ran: boolean; items: Item[]; lang: Lang; before?: React.ReactNode; after?: React.ReactNode;
}) {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const sorted = [...items].sort((a, b) => RANK[a.tone] - RANK[b.tone]);
  const n = (tone: Tone) => items.filter((i) => i.tone === tone).length;
  const counts: [Tone, number, string][] = [
    ["warn", n("warn"), t("need attention", "pedem atenção")],
    ["neutral", n("neutral"), t("for context", "para contexto")],
    ["ok", n("ok"), t("match", "conferem")],
  ];
  return (
    <Fold
      storageKey={`damma-report:${id}:${name}`}
      summary={
        <span className="flex flex-col gap-2">
          <span className="flex flex-col gap-0.5 border-l-4 border-accent pl-3">
            <span className="text-xl font-semibold text-accent">{name}</span>
            <span className="text-sm text-ink-soft">{subtitle}</span>
          </span>
          {ran && items.length > 0 && (
            <span className="flex flex-wrap gap-2">
              {counts.filter(([, c]) => c > 0).map(([tone, c, label]) => <Badge key={tone} label={`${c} ${label}`} tone={tone} />)}
            </span>
          )}
        </span>
      }
    >
      {ran ? (
        <>
          {before}
          {sorted.map((i) => <div key={i.key}>{i.node}</div>)}
          {after}
        </>
      ) : null}
    </Fold>
  );
}

function CryptoClaim({ c, lang }: { c: CheckedClaim; lang: Lang }) {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const v = verdictLabel(c.verdict, lang);
  const metric = METRIC[c.metric] ? tr(lang, ...METRIC[c.metric]) : c.metric.replaceAll("_", " ");
  const then = c.coingecko_range_at_publication
    ? `${fmt(c.coingecko_range_at_publication.low, c.unit, lang)} ${t("to", "a")} ${fmt(c.coingecko_range_at_publication.high, c.unit, lang)}`
    : fmt(c.coingecko_value_at_publication, c.unit, lang);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge {...v} />
        <span className="text-sm text-ink-soft">
          {c.token ? `${c.token.name ?? ""} (${c.token.symbol?.toUpperCase() ?? "?"})` : c.token_mention ?? t("token not identified", "token não identificado")} · {metric}
          {c.period ? ` (${c.period})` : ""}
        </span>
      </div>
      <blockquote className="italic">&ldquo;{c.quote}&rdquo;</blockquote>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt>{t("The content says", "O conteúdo diz")}</dt>
        <dd className="text-right font-semibold">{fmt(c.claimed_value, c.unit, lang)}</dd>
        <dt>{t("CoinGecko at publication", "CoinGecko na publicação")}</dt>
        <dd className="text-right font-semibold">{then}</dd>
      </dl>
      {c.difference && c.verdict !== "confirmed" && <p className="text-sm text-ink-soft">{t("Difference", "Diferença")}: {c.difference}</p>}
    </div>
  );
}

export default function ReportPage(props: PageProps<"/report/[id]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-ink-soft">Loading report... / Carregando laudo...</p>}>
      <ReportBody params={props.params} />
    </Suspense>
  );
}

async function ReportBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = await loadReport(id);
  if (!stored) notFound();
  if (isPostReport(stored.report)) redirect(`/post?id=${id}`); // post reports have their own page
  const r = stored.report;
  const lang = langOf(r);
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const s = r.summary;
  const h = headline(r);
  const notes = keepInMind(r);
  const plan = r.steps.step4_blocks?.plan;
  const coverage = r.steps.step4_blocks?.coverage;
  const crypto = r.steps.step5_cross_check.claims;
  const br = r.steps.step4_br_market_block?.claims ?? [];
  const defi = (r.steps as { step4_defi_block?: { claims: import("@/lib/defillama/check").DefiCheckedClaim[] } }).step4_defi_block?.claims ?? [];
  const jb = r.steps.step4_journalistic_block;
  const facts = (jb?.facts ?? []).filter((f) => f.verdict !== "insufficient_evidence" || f.calculation);
  const cb = r.steps.step4_compliance_block;
  const rep = r.steps.step4_reputational_block;
  const authors = (r.steps as { step4_authors?: import("@/lib/compliance/authors").AuthorsSection }).step4_authors ?? null;
  const outside = outsideCount(r);
  const pc = r.steps.step4_post_checks;
  const postItems = [...(pc?.stock_claims ?? []), ...(pc?.br_bonds ?? [])];
  const postCrypto = pc?.market_claims ?? [];
  const context = (r.steps as { step4_market_context?: { items: import("@/lib/market-br/companies").MarketContextItem[] } }).step4_market_context?.items ?? [];
  const invest = investmentItems(r);
  const officialByQuote = new Map(((r.steps as { step4_official_search?: { items: import("@/lib/official/search").OfficialResult[] } }).step4_official_search?.items ?? []).map((o) => [o.quote, o]));
  const finaRan = invest.length > 0 || context.length > 0 || crypto.length > 0 || br.length > 0 || defi.length > 0 || postItems.length > 0 || postCrypto.length > 0 || (pc?.targets.length ?? 0) > 0;

  const card = "flex flex-col gap-2 rounded-xl border border-line p-4 text-sm";
  const jItems: Item[] = [
    ...facts.map((f) => {
      const fl = f.verdict !== "insufficient_evidence" ? factLabel(f.verdict, lang) : null;
      const cl = f.calculation ? calcLabel(f.calculation.consistent, lang) : null;
      return {
        tone: worst(...[fl?.tone, cl?.tone].filter((x): x is Tone => !!x)),
        key: `f-${f.id}`,
        node: (
          <div className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {fl && <Badge {...fl} />}
              {cl && <Badge {...cl} />}
            </div>
            <span className="italic">&ldquo;{f.quote}&rdquo;</span>
            {f.calculation && <span className="text-ink-soft">{f.calculation.detail} {t("This checks only the arithmetic, not whether the values are true.", "Isso confere só a conta, não se os valores são verdadeiros.")}</span>}
            <span className="text-ink-soft">{t("Source in the content", "Fonte no conteúdo")}: {f.source_in_text ?? t("none given", "nenhuma")}</span>
            {f.evidence?.map((e) => (
              <span key={e.source + e.record} className="text-ink-soft">{t("Official record", "Registro oficial")}: {e.source}, {e.record}.</span>
            ))}
          </div>
        ),
      };
    }),
    ...(jb?.cvm_companies ?? []).map((c) => ({
      tone: "neutral" as Tone,
      key: `cvm-${c.ticker}`,
      node: (
        <div className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
          <Badge label={t("Company registration (CVM)", "Registro da empresa (CVM)")} tone="neutral" />
          <span className="italic">&ldquo;{c.quote}&rdquo;</span>
          <span className="text-ink-soft">{c.detail} {t("Source", "Fonte")}: {c.source}.</span>
        </div>
      ),
    })),
  ];
  const quoteItem = (key: string, badge: { label: string; tone: Tone }, quote: string, ...rest: React.ReactNode[]): Item => ({
    tone: badge.tone,
    key,
    node: (
      <div className={card}>
        <Badge {...badge} />
        <span className="italic">&ldquo;{quote}&rdquo;</span>
        {rest}
      </div>
    ),
  });
  const fItems: Item[] = [
    ...crypto.map((c) => ({ tone: verdictLabel(c.verdict, lang).tone, key: `c-${c.id}`, node: <CryptoClaim c={c} lang={lang} /> })),
    ...postCrypto.map((c) => ({ tone: verdictLabel(c.verdict, lang).tone, key: `pc-${c.id}${c.quote}`, node: <CryptoClaim c={c} lang={lang} /> })),
    ...postItems.map((c) => quoteItem(`pi-${c.quote}${c.detail}`, verdictLabel(c.verdict, lang), c.quote, <span key="d" className="text-ink-soft">{c.detail}</span>)),
    ...(pc?.targets ?? []).map((x) =>
      quoteItem(
        `tg-${x.quote}`,
        { label: t("Price target: a prediction, never rated", "Preço-alvo: previsão, nunca avaliada"), tone: "neutral" },
        x.quote,
        x.price_at_check_usd !== null ? (
          <span key="p" className="text-ink-soft">{t("CoinGecko price at the check", "Preço na CoinGecko na checagem")}: {fmt(x.price_at_check_usd, "USD", lang)}</span>
        ) : null,
      ),
    ),
    ...defi.map((c) =>
      quoteItem(`df-${c.metric}${c.protocol.slug}${c.claimed_value}`, verdictLabel(c.verdict, lang), c.quote, <span key="d" className="text-ink-soft">{c.detail} {t("Source", "Fonte")}: {c.data_source}.</span>),
    ),
    ...br.map((c) =>
      quoteItem(
        `br-${c.metric}${c.asset}${c.claimed_value}`,
        verdictLabel(c.verdict, lang),
        c.quote,
        <span key="d" className="text-ink-soft">{c.detail}{c.data_source ? ` ${t("Source", "Fonte")}: ${c.data_source}.` : ""}</span>,
        c.divergence ? <span key="v" className="text-ink-soft">{divergenceText(c.divergence, lang)}</span> : null,
      ),
    ),
    ...invest.map((q) => {
      const o = officialByQuote.get(q);
      return quoteItem(
        `iv-${q}`,
        officialLabel(o?.verdict ?? null, lang),
        q,
        o?.excerpt && o.url ? (
          <span key="e" className="text-ink-soft">
            {t("Official record", "Registro oficial")}: &ldquo;{o.excerpt}&rdquo; (<a href={o.url} className="underline" target="_blank" rel="noreferrer">{o.title ?? new URL(o.url).hostname}</a>)
          </span>
        ) : null,
        <span key="d" className="text-ink-soft">{o ? o.detail : t("An investment amount. It was not searched in official sources in this report.", "Valor de investimento. Não foi buscado em fontes oficiais neste laudo.")}</span>,
      );
    }),
    ...context.map((c) =>
      quoteItem(`cx-${c.ticker}`, { label: t("Market context", "Contexto de mercado"), tone: "neutral" }, c.quote, <span key="d" className="text-ink-soft">{c.detail} {t("Source", "Fonte")}: {c.source}.</span>),
    ),
  ];
  const cItems: Item[] = (cb?.rules ?? []).map((x) => ({
    tone: complianceTone(x.result),
    key: `r-${x.rule}`,
    node: (
      <div className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{x.name}</span>
          <Badge label={complianceResult(x.result, lang)} tone={complianceTone(x.result)} />
        </div>
        {x.detail && <span className="text-ink-soft">{x.detail}</span>}
        {x.quotes.slice(0, 3).map((q) => <span key={q} className="italic">&ldquo;{q}&rdquo;</span>)}
      </div>
    ),
  }));

  return (
    <div className="flex flex-1 flex-col">
      <main lang={lang === "pt" ? "pt-BR" : "en"} className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-3">
          <DammaLogo />
          <ReportNav entry={{ id, kind: "article", title: reportTitle(r.input.article_url, r.input.text), checked_at: r.created_at }} />
          <p className="font-mono text-xs uppercase tracking-wider text-accent">{t("DAMMA report · page 1 of 2", "Laudo DAMMA · página 1 de 2")}</p>
          <h1 className="text-3xl font-semibold">{t("What we found in this content", "O que encontramos neste conteúdo")}</h1>
          <div className={`flex flex-col gap-3 rounded-2xl p-5 ${TONE[h.tone].split(" ")[0]}`}>
            <span className={`w-fit rounded-full bg-card px-3 py-0.5 text-sm font-semibold ${TONE[h.tone].split(" ")[1]}`}>{h.tag}</span>
            <p className="text-2xl font-semibold">{h.text}</p>
            {s.claims_checked > 0 && (
              <div className="flex h-2.5 overflow-hidden rounded-full bg-card" aria-hidden>
                <div className="bg-ok" style={{ flex: s.confirmed }} />
                <div className="bg-warn" style={{ flex: s.overstated + s.inaccurate + s.differs_from_coingecko + (s.differs_from_cited_source ?? 0) + ((s as { imprecise_or_misleading?: number }).imprecise_or_misleading ?? 0) }} />
                <div className="bg-line" style={{ flex: s.inconclusive }} />
              </div>
            )}
          </div>
          <p className="text-xs text-ink-soft">
            {(r.input as { published_at_source?: string }).published_at_source === "check_time"
              ? t("No publication time", "Sem data de publicação")
              : `${t("Published", "Publicado em")} ${when(r.input.published_at, lang)}`}{" "}
            · {t("checked", "checado em")} {when(r.created_at, lang)}
            {r.input.author_handle ? ` · ${t("author", "autor")} ${r.input.author_handle}` : ""}
            {r.input.article_url && (
              <>
                {" · "}
                <a href={r.input.article_url} className="underline" target="_blank" rel="noreferrer">{t("original link", "link original")}</a>
              </>
            )}
          </p>
        </header>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5">
          <DammaSeal lang={lang} />
          <CopyResult
            text={`${t("DAMMA report", "Laudo DAMMA")}: ${h.text}.${coverage ? ` ${coverage.sentence}` : ""}`}
            path={`/report/${id}`}
            labels={{
              copy: t("Copy the result", "Copiar o resultado"),
              done: t("Copied", "Copiado"),
              hint: t("Paste it where you found the content: a reply, a comment or a message.", "Cole onde você encontrou o conteúdo: numa resposta, num comentário ou numa mensagem."),
            }}
          />
        </section>

        {notes.length > 0 && (
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5">
            <h2 className="text-lg font-semibold">{t("What to keep in mind", "O que levar em conta")}</h2>
            <ul className="list-disc pl-5 text-sm">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
        )}

        <Block
          id={id}
          lang={lang}
          name={t("Journalistic", "Jornalístico")}
          subtitle={t("Factual statements in the content and the source it gives.", "Afirmações factuais do conteúdo e a fonte que ele dá.")}
          ran={plan?.journalistic?.run ?? !!jb}
          items={jItems}
          before={
            <>
              {jb && jb.summary && jb.summary.supported + jb.summary.refuted > 0 && (
                <p className="text-sm">
                  {t(
                    `${jb.summary.supported} supported and ${jb.summary.refuted} refuted by official records. No single score for the content.`,
                    `${jb.summary.supported} confirmada(s) e ${jb.summary.refuted} desmentida(s) por registros oficiais. Não há nota única para o conteúdo.`,
                  )}
                </p>
              )}
              {facts.length === 0 && <p className="text-sm text-ink-soft">{t("No factual statement to show on this page.", "Nenhuma afirmação factual para mostrar nesta página.")}</p>}
            </>
          }
        />

        <Block
          id={id}
          lang={lang}
          name="Finews"
          subtitle={t("Market numbers compared with public data at the time of publication.", "Números de mercado comparados com dados públicos na hora da publicação.")}
          ran
          items={fItems}
          before={!finaRan && <p className="text-sm text-ink-soft">{t("This content has no market numbers to compare.", "Este conteúdo não tem números de mercado para comparar.")}</p>}
          after={
            pc?.filing && (
              <p className="text-sm text-ink-soft">
                SEC EDGAR: {pc.filing.form} {pc.filing.filer}, {t("position on", "posição em")} {pc.filing.period}, {t("filed on", "entregue em")} {pc.filing.filing_date}.{" "}
                <a className="underline" href={pc.filing.url} target="_blank" rel="noreferrer">{t("Filing", "Documento")}</a>
              </p>
            )
          }
        />

        <Block
          id={id}
          lang={lang}
          name="Compliance"
          subtitle={t("Interests and persuasion in the content. Context, never a verdict about a person.", "Interesses e persuasão no conteúdo. Contexto, nunca um veredito sobre uma pessoa.")}
          ran={plan?.compliance?.run ?? !!cb}
          items={cItems}
          after={
            authors ? (
              <div className="flex flex-col gap-3 rounded-xl border border-line p-4 text-sm">
                <span className="font-medium">{t("Authors", "Autores")}</span>
                {authors.items.length === 0 && <span className="text-ink-soft">{t("The content and the page do not say who wrote it.", "O conteúdo e a página não dizem quem escreveu.")}</span>}
                {authors.items.map((a) => (
                  <div key={a.kind + a.name} className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{a.name}</span>
                      <span className="text-ink-soft">({a.from})</span>
                      <Badge {...cvmLabel(a.cvm.result, lang)} />
                    </div>
                    <span className="text-ink-soft">{a.cvm.detail}</span>
                  </div>
                ))}
                {authors.history && <span className="text-ink-soft">{t("History in DAMMA", "Histórico na DAMMA")}: {authors.history}</span>}
                <span className="text-xs text-ink-soft">{authors.note} {t("Source", "Fonte")}: {authors.source}.</span>
              </div>
            ) : (
              rep && <p className="text-sm text-ink-soft">{t("Track record", "Histórico")}: {rep.verdict}</p>
            )
          }
        />

        {outside > 0 && (
          <Link
            href={`/report/${id}/outside`}
            className="flex items-center justify-between gap-4 rounded-2xl border-2 border-accent bg-card p-5 hover:bg-accent-soft"
          >
            <span className="flex flex-col">
              <span className="font-display text-lg font-semibold text-accent">{t("Page 2: outside the blocks", "Página 2: fora dos blocos")}</span>
              <span className="text-sm text-ink-soft">
                {t(`${outside} statement(s) that this report lists but does not analyse.`, `${outside} afirmação(ões) que o laudo lista, mas não analisa.`)}
              </span>
            </span>
            <span className="text-2xl text-accent" aria-hidden>&rarr;</span>
          </Link>
        )}

        {coverage && (
          <p className="rounded-xl bg-accent-soft px-4 py-3 text-sm">
            <span className="font-semibold text-accent">{t("Coverage", "Cobertura")}: </span>
            {coverage.sentence}{" "}
            {outside > 0 && (
              <Link href={`/report/${id}/outside`} className="font-medium text-accent underline">
                {t("See what is outside the blocks", "Ver o que ficou fora dos blocos")} &rarr;
              </Link>
            )}
          </p>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 text-sm">
          <h2 className="text-lg font-semibold">{t("Proof on Solana", "Prova na Solana")}</h2>
          <p className="text-ink-soft">
            {t(
              "The fingerprint (SHA-256) of this report can be registered on Solana devnet. Anyone can then check that the report was not changed.",
              "A impressão digital (SHA-256) deste laudo pode ser registrada na devnet da Solana. Depois, qualquer pessoa confere se o laudo foi alterado.",
            )}
          </p>
          <p className="break-all font-mono text-xs text-ink-soft">
            SHA-256: {stored.sha256} · <a className="underline" href={`/api/report/${r.report_id}`}>JSON</a> ·{" "}
            <Link className="underline" href={`/verify?id=${r.report_id}`}>{t("Verify it yourself", "Confira você mesmo")}</Link>
          </p>
          <RegisterPanel reportId={r.report_id} sha256={stored.sha256} />
        </section>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {r.disclaimer}{" "}
        <a href="https://www.coingecko.com" className="underline">{t("Data provided by CoinGecko", "Dados fornecidos pela CoinGecko")}</a>
      </footer>
    </div>
  );
}
