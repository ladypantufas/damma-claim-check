// Public report page (DAMMA step 6), redesigned for the final reader (Bianca, 14/12/2026).
// Two tabs: "This analysis" (result, what to keep in mind, each item checked by the blocks
// that ran) and "Outside this analysis" (statements no block of this analysis covers).
// RULE (Bianca, 14/12/2026): the method is never shown on this page: no rule ids, thresholds,
// weights, models or method text. Presentation only: everything comes from the stored report JSON.

import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import type { StoredReport } from "@/lib/report/build";
import { divergenceText } from "@/lib/market-br/check";
import RegisterPanel from "@/components/RegisterPanel";
import { DammaLogo } from "@/components/DammaLogo";
import ReportNav from "@/components/ReportNav";
import { reportTitle } from "@/lib/history";

type Report = StoredReport["report"];
type CheckedClaim = Report["steps"]["step5_cross_check"]["claims"][number];

const FACT: Record<string, { label: string; cls: string }> = {
  supported: { label: "✓ Supported by an official record", cls: "bg-ok-soft text-ok" },
  refuted: { label: "✗ Contradicted by an official record", cls: "bg-warn-soft text-warn" },
  conflicting_evidence_or_cherry_picking: { label: "≠ Records point different ways", cls: "bg-warn-soft text-warn" },
};

const BR: Record<string, { label: string; cls: string }> = {
  confirmed: { label: "✓ Matches", cls: "bg-ok-soft text-ok" },
  inaccurate: { label: "✗ Does not match", cls: "bg-warn-soft text-warn" },
  differs_from_cited_source: { label: "≠ Differs from the cited source", cls: "bg-warn-soft text-warn" },
  inconclusive: { label: "? Could not decide", cls: "bg-line text-ink-soft" },
  not_checked: { label: "· Not checked", cls: "bg-line text-ink-soft" },
};

const COMPLIANCE: Record<string, { label: string; cls: string }> = {
  matches: { label: "✓ OK", cls: "bg-ok-soft text-ok" },
  none_found: { label: "✓ None found", cls: "bg-ok-soft text-ok" },
  declared: { label: "✓ Declared", cls: "bg-ok-soft text-ok" },
  not_applicable: { label: "Not applicable", cls: "bg-line text-ink-soft" },
  not_checked: { label: "Not checked", cls: "bg-line text-ink-soft" },
  differs: { label: "! Differs", cls: "bg-warn-soft text-warn" },
  not_declared: { label: "! Not declared", cls: "bg-warn-soft text-warn" },
  found: { label: "! Found", cls: "bg-warn-soft text-warn" },
};

const BLOCK_LABEL: Record<string, string> = {
  journalistic: "Journalistic",
  news: "FinaNews (crypto)",
  br_market: "FinaNews (Brazil)",
  compliance: "Compliance",
  reputational: "Track record",
};

const PLAIN: Record<string, { label: string; cls: string }> = {
  confirmed: { label: "\u2713 Matches", cls: "bg-ok-soft text-ok" },
  overstated: { label: "\u2191 Higher than the data", cls: "bg-warn-soft text-warn" },
  inaccurate: { label: "\u2717 Does not match", cls: "bg-warn-soft text-warn" },
  differs_from_coingecko: { label: "\u2260 Differs from CoinGecko", cls: "bg-warn-soft text-warn" },
  differs_from_cited_source: { label: "\u2260 Differs from the cited source", cls: "bg-warn-soft text-warn" },
  inconclusive: { label: "? Could not decide", cls: "bg-line text-ink-soft" },
  not_checked: { label: "\u00b7 Not checked (limit)", cls: "bg-line text-ink-soft" },
};

function headline(s: Report["summary"]) {
  const n = s.claims_checked;
  if (n === 0) return { tag: "No market numbers to check", cls: "bg-line text-ink-soft", text: "This text has no market numbers we could compare with market data." };
  const text = `${s.confirmed} of ${n} market number${n === 1 ? "" : "s"} match the market data`;
  if (s.confirmed === n) return { tag: "Numbers match", cls: "bg-ok-soft text-ok", text };
  if (s.overstated + s.inaccurate === 0) return { tag: "Mostly matches", cls: "bg-ok-soft text-ok", text };
  return { tag: "Some numbers do not match", cls: "bg-warn-soft text-warn", text };
}

function keepInMind(r: Report): string[] {
  const s = r.summary;
  const s2 = r.steps.step2_alterations;
  const s3 = r.steps.step3_sources_and_authors;
  const out: string[] = [];
  // Warnings about time (old text, rule no longer in force) come first (P3, 13/12/2026).
  for (const w of r.warnings ?? []) {
    if (w.code === "cited_rule_no_longer_in_force") out.push(`${w.ref} is no longer in force. ${w.detail} Checked on ${w.checked_at}.`);
    else out.push(w.detail);
  }
  const bad = s.overstated + s.inaccurate;
  if (bad) out.push(`${bad} number${bad === 1 ? " does" : "s do"} not match market data at the time of publication.`);
  const cited = s.differs_from_cited_source ?? 0;
  if (cited) out.push(`${cited} number${cited === 1 ? "" : "s"} differ${cited === 1 ? "s" : ""} from our data source, but the text names its own source. This is not called an error; each case shows what diverges.`);
  if (s.differs_from_coingecko) out.push(`${s.differs_from_coingecko} volume number${s.differs_from_coingecko === 1 ? "" : "s"} differ${s.differs_from_coingecko === 1 ? "s" : ""} from CoinGecko. Data sources often report volume differently, so this is not called an error.`);
  if (s2.out_of_context.flags.length) out.push(`${s2.out_of_context.flags.length} sentence(s) may come from another context, such as an ad.`);
  if (s2.unsupported_conclusions.length) out.push(`${s2.unsupported_conclusions.length} conclusion(s) are stated as fact without supporting data in the text.`);
  if (s3.author.status === "third_party" && r.input.author_handle) out.push(`Posted by ${r.input.author_handle}, which is not the official account of the token(s) mentioned.`);
  if (s3.conflict_of_interest.status === "not_declared") out.push("The text does not say whether the author holds, or was paid to promote, these tokens.");
  if (s3.conflict_of_interest.status === "declared") out.push("The text declares a possible conflict of interest (see details).");
  const interested = (s3.people_and_organizations_quoted?.attributed ?? []).filter((a) => a.interested_source).length;
  if (interested) out.push(`${interested} quote(s) come from people or organizations with an interest in the subject.`);
  if (s.not_checkable) out.push(`${s.not_checkable} statement(s) are opinions, predictions or facts without a market number, so they were not checked.`);
  return out;
}

const METRIC: Record<string, string> = { price_change_pct: "price change", volume_24h: "trading volume", market_cap: "market cap", price: "price" };

const NOT_CHECKABLE: Record<string, string> = {
  opinion_or_prediction: "Opinion or prediction",
  non_numeric_fact: "Fact without a market number",
  derivatives_market: "Derivatives market (not comparable with spot data)",
  price_level_analysis: "Chart level, threshold or condition (support, resistance, target)",
  fund_flows: "Money in or out of funds such as ETFs (not trading volume)",
  order_flow: "Buyers against sellers (a balance, not total volume)",
};

const fmt = (v: number | null | undefined, unit: string) =>
  v === null || v === undefined ? "n/a" : unit === "percent" ? `${Number(v.toFixed(2))}%` : `$${v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : Number(v.toPrecision(4))}`;
const when = (iso: string | null) => (iso ? new Date(iso).toUTCString().replace("GMT", "UTC") : "not given");

const Badge = ({ v }: { v: { label: string; cls: string } }) => <span className={`w-fit rounded-full px-3 py-0.5 text-sm font-medium ${v.cls}`}>{v.label}</span>;

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-line bg-card p-6 shadow-sm">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        {sub && <p className="text-sm text-ink-soft">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

const Item = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-col gap-2 rounded-2xl border border-line bg-background/60 p-4 text-sm">{children}</div>
);

function ClaimCard({ c }: { c: CheckedClaim }) {
  const v = PLAIN[c.verdict] ?? PLAIN.inconclusive;
  const then = c.coingecko_range_at_publication
    ? `${fmt(c.coingecko_range_at_publication.low, c.unit)} to ${fmt(c.coingecko_range_at_publication.high, c.unit)}`
    : fmt(c.coingecko_value_at_publication, c.unit);
  return (
    <Item>
      <div className="flex flex-wrap items-center gap-2">
        <Badge v={v} />
        <span className="text-ink-soft">
          {c.token ? `${c.token.name ?? ""} (${c.token.symbol?.toUpperCase() ?? "?"})` : c.token_mention ?? "token not identified"} · {METRIC[c.metric] ?? c.metric.replaceAll("_", " ")}
          {c.period ? ` (${c.period})` : ""}
        </span>
      </div>
      <blockquote className="text-base italic">&ldquo;{c.quote}&rdquo;</blockquote>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        <dt>The text says</dt>
        <dd className="text-right font-semibold">{fmt(c.claimed_value, c.unit)}</dd>
        <dt>CoinGecko when it was published</dt>
        <dd className="text-right font-semibold">{then}</dd>
      </dl>
      <p className="text-ink-soft">{c.explanation}</p>
    </Item>
  );
}

export default function ReportPage(props: PageProps<"/report/[id]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-ink-soft">Loading report...</p>}>
      <ReportBody params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ReportBody({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const tab = (await searchParams).tab === "outside" ? "outside" : "main";
  const stored = await loadReport(id);
  if (!stored) notFound();
  if (isPostReport(stored.report)) redirect(`/post?id=${id}`); // post reports have their own page
  const r = stored.report;
  const s = r.summary;
  const s3 = r.steps.step3_sources_and_authors;
  const blocks = r.steps.step4_blocks;
  const journalistic = r.steps.step4_journalistic_block;
  const facts = (journalistic?.facts ?? []).filter((f) => f.verdict && f.verdict !== "insufficient_evidence");
  const factsWithout = (journalistic?.facts ?? []).filter((f) => !f.verdict || f.verdict === "insufficient_evidence");
  const br = r.steps.step4_br_market_block?.claims ?? [];
  const compliance = r.steps.step4_compliance_block?.rules ?? [];
  const notChecked = r.steps.step4_news_block.not_checkable;
  const outsideItems = blocks?.coverage?.outside_blocks.items ?? [];
  const outsideCount = outsideItems.length + notChecked.length + factsWithout.length;
  const ran = blocks ? Object.entries(blocks.plan).filter(([, p]) => p.run).map(([b]) => b) : [];
  const h = headline(s);
  const notes = keepInMind(r);
  const quoted = s3.people_and_organizations_quoted?.attributed ?? [];
  const title = s3.article_page?.title ?? reportTitle(r.input.article_url, r.input.text);
  const tabCls = (on: boolean) => `rounded-full px-4 py-2 text-sm font-medium ${on ? "bg-accent text-white" : "text-ink-soft hover:bg-line"}`;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-4">
          <DammaLogo />
          <ReportNav entry={{ id, kind: "article", title: reportTitle(r.input.article_url, r.input.text), checked_at: r.created_at }} />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">DAMMA report</p>
            <h1 className="text-3xl font-semibold leading-tight">{title}</h1>
            <p className="text-sm text-ink-soft">
              Checked {when(r.created_at)} · published {when(r.input.published_at)}
              {r.input.author_handle ? ` · by ${r.input.author_handle}` : ""}
            </p>
          </div>
          <div className={`flex flex-col gap-3 rounded-3xl p-6 ${h.cls.split(" ")[0]}`}>
            <span className={`w-fit rounded-full bg-card px-3 py-0.5 text-sm font-semibold ${h.cls.split(" ")[1]}`}>{h.tag}</span>
            <p className="text-2xl font-semibold">{h.text}</p>
            {s.claims_checked > 0 && (
              <div className="flex h-2.5 overflow-hidden rounded-full bg-card" aria-hidden>
                <div className="bg-ok" style={{ flex: s.confirmed }} />
                <div className="bg-warn" style={{ flex: s.overstated + s.inaccurate + s.differs_from_coingecko + (s.differs_from_cited_source ?? 0) }} />
                <div className="bg-line" style={{ flex: s.inconclusive }} />
              </div>
            )}
          </div>
          {ran.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">Blocks in this analysis:</span>
              {ran.map((b) => (
                <span key={b} className="rounded-full border border-accent bg-accent-soft px-3 py-0.5 font-medium text-accent">{BLOCK_LABEL[b] ?? b}</span>
              ))}
            </div>
          )}
        </header>

        <nav className="flex w-fit flex-wrap gap-1 rounded-full border border-line bg-card p-1">
          <Link href={`/report/${id}`} className={tabCls(tab === "main")}>This analysis</Link>
          <Link href={`/report/${id}?tab=outside`} className={tabCls(tab === "outside")}>Outside this analysis ({outsideCount})</Link>
        </nav>

        {tab === "main" ? (
          <>
            {notes.length > 0 && (
              <Card title="What to keep in mind">
                <ul className="flex flex-col gap-2 text-sm">
                  {notes.map((n) => (
                    <li key={n} className="flex gap-2"><span aria-hidden className="text-accent">&#9679;</span>{n}</li>
                  ))}
                </ul>
              </Card>
            )}

            {r.steps.step5_cross_check.claims.length > 0 && (
              <Card title="Market numbers" sub="Each number in the text, next to CoinGecko data at the time of publication.">
                {r.steps.step5_cross_check.claims.map((c) => <ClaimCard key={c.id} c={c} />)}
              </Card>
            )}

            {br.length > 0 && (
              <Card title="Brazilian market numbers" sub="B3, Ibovespa, Selic and minimum wage, next to public data.">
                {br.map((c) => (
                  <Item key={c.metric + c.asset + c.claimed_value}>
                    <Badge v={BR[c.verdict] ?? BR.inconclusive} />
                    <blockquote className="text-base italic">&ldquo;{c.quote}&rdquo;</blockquote>
                    <p className="text-ink-soft">{c.detail} Source: {c.data_source}.</p>
                    {c.divergence && <p className="text-ink-soft">What diverges: {divergenceText(c.divergence)}</p>}
                  </Item>
                ))}
              </Card>
            )}

            {facts.length > 0 && (
              <Card title="Facts" sub="Statements that an official record supports or contradicts.">
                {facts.map((f) => (
                  <Item key={f.id}>
                    <Badge v={FACT[f.verdict as string] ?? FACT.conflicting_evidence_or_cherry_picking} />
                    <blockquote className="text-base italic">&ldquo;{f.quote}&rdquo;</blockquote>
                    {f.detail && <p className="text-ink-soft">{f.detail}</p>}
                    <p className="text-ink-soft">Source given by the text: {f.source_in_text ?? "none"}</p>
                  </Item>
                ))}
              </Card>
            )}

            {compliance.length > 0 && (
              <Card title="Compliance" sub="Interests, disclosures and persuasion in the text.">
                {compliance.map((x) => (
                  <Item key={x.rule}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{x.name}</span>
                      <Badge v={COMPLIANCE[x.result] ?? COMPLIANCE.not_checked} />
                    </div>
                    <p className="text-ink-soft">{x.detail}</p>
                    {x.quotes.slice(0, 3).map((q) => <p key={q} className="italic">&ldquo;{q}&rdquo;</p>)}
                  </Item>
                ))}
              </Card>
            )}

            <Card title="Who is speaking">
              <ul className="flex flex-col gap-3 text-sm">
                <li>Author: {s3.article_page?.authors.join(", ") || s3.byline_in_text?.name || r.input.author_handle || "not declared"}</li>
                {quoted.map((a) => (
                  <li key={a.quote + a.speaker} className="flex flex-col gap-1">
                    <span>
                      <span className="font-medium">{a.speaker}</span>
                      {a.role ? ` (${a.role})` : ""}
                      {a.interested_source && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">has an interest in the subject</span>}
                    </span>
                    <span className="italic text-ink-soft">&ldquo;{a.quote}&rdquo;</span>
                  </li>
                ))}
                {r.steps.step4_reputational_block && <li className="text-ink-soft">{r.steps.step4_reputational_block.verdict}</li>}
                {s3.sources.length > 0 && <li className="text-ink-soft">{s3.sources.length} link(s) to other sources in the text.</li>}
              </ul>
            </Card>

            <details className="rounded-3xl border border-line bg-card p-6">
              <summary className="cursor-pointer font-medium">Text checked</summary>
              <p className="mt-3 whitespace-pre-wrap text-sm">{r.input.text}</p>
              {r.input.article_url && (
                <p className="mt-2 break-all text-sm">
                  Link: <a href={r.input.article_url} className="underline" target="_blank" rel="noreferrer">{r.input.article_url}</a>
                </p>
              )}
            </details>
          </>
        ) : (
          <Card title="Outside this analysis" sub="Statements that the blocks of this analysis do not cover. They are listed, not rated.">
            {outsideCount === 0 && <p className="text-sm text-ink-soft">Nothing outside this analysis.</p>}
            {notChecked.map((n) => (
              <Item key={n.quote}>
                <span className="w-fit rounded-full bg-line px-3 py-0.5 text-xs font-medium text-ink-soft">{NOT_CHECKABLE[n.reason] ?? n.reason.replaceAll("_", " ")}</span>
                <p className="italic">&ldquo;{n.quote}&rdquo;</p>
              </Item>
            ))}
            {factsWithout.map((f) => (
              <Item key={f.id}>
                <span className="w-fit rounded-full bg-line px-3 py-0.5 text-xs font-medium text-ink-soft">No official record to compare</span>
                <p className="italic">&ldquo;{f.quote}&rdquo;</p>
                <p className="text-ink-soft">Source given by the text: {f.source_in_text ?? "none"}</p>
              </Item>
            ))}
            {outsideItems.map((i) => (
              <Item key={i.quote}>
                <span className="w-fit rounded-full bg-line px-3 py-0.5 text-xs font-medium text-ink-soft">{i.topics.join(", ").replaceAll("_", " ")}</span>
                <p className="italic">&ldquo;{i.quote}&rdquo;</p>
              </Item>
            ))}
          </Card>
        )}

        <section className="flex flex-col gap-2 rounded-3xl border border-line bg-card p-6 text-sm">
          <h2 className="text-xl font-semibold">Proof</h2>
          <p className="text-ink-soft">Fingerprint (SHA-256) of this report. If one character changes, the fingerprint changes.</p>
          <p className="break-all font-mono text-xs">{stored.sha256}</p>
        </section>
        <RegisterPanel reportId={r.report_id} sha256={stored.sha256} />
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {r.disclaimer}{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>
      </footer>
    </div>
  );
}
