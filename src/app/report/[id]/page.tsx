// Public report page (DAMMA step 6). Written for someone with no context:
// a plain-language headline and what to keep in mind first, then one simple card
// per claim, then the technical steps, method and proof folded away.
// Presentation only: everything shown is derived from the stored report JSON.

import { Suspense } from "react";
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

const VERDICT: Record<string, { label: string; help: string; cls: string }> = {
  confirmed: { label: "Confirmed", help: "Matches CoinGecko data within the tolerance.", cls: "bg-accent-soft text-accent" },
  overstated: { label: "Overstated", help: "Outside the tolerance, in the direction that favors the text's story.", cls: "bg-warn-soft text-warn" },
  inaccurate: { label: "Inaccurate", help: "Outside the tolerance.", cls: "bg-warn-soft text-warn" },
  differs_from_coingecko: { label: "Differs from CoinGecko", help: "Volume differs between data sources; this is not called an error.", cls: "bg-line text-foreground" },
  differs_from_cited_source: { label: "Differs from the cited source", help: "The text names its own data source and our source gives another value. Not called an error; the report shows what diverges.", cls: "bg-line text-foreground" },
  inconclusive: { label: "Inconclusive", help: "The method could not decide. The reason is shown.", cls: "bg-line text-ink-soft" },
  not_checked: { label: "Not checked", help: "Left out on purpose (limit of assets per report on the free data plan).", cls: "bg-line text-ink-soft" },
};

const CF4: Record<string, string> = {
  supported: "supported by an official record",
  refuted: "refuted by an official record",
  conflicting_evidence_or_cherry_picking: "conflicting evidence",
  insufficient_evidence: "insufficient evidence",
};

const PLAIN: Record<string, { label: string; cls: string }> = {
  confirmed: { label: "\u2713 Matches", cls: "bg-accent-soft text-accent" },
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
  if (s.confirmed === n) return { tag: "Numbers match", cls: "bg-accent-soft text-accent", text };
  if (s.overstated + s.inaccurate === 0) return { tag: "Mostly matches", cls: "bg-accent-soft text-accent", text };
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

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <h2 className="text-lg font-semibold">
        <span className="mr-2 font-mono text-sm text-accent">Step {n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const Status = ({ s }: { s: string }) => <span className="rounded-full bg-line px-2 py-0.5 font-mono text-xs">{s.replaceAll("_", " ")}</span>;

function ClaimCard({ c }: { c: CheckedClaim }) {
  const v = PLAIN[c.verdict] ?? PLAIN.inconclusive;
  const tech = VERDICT[c.verdict] ?? VERDICT.inconclusive;
  const then = c.coingecko_range_at_publication
    ? `${fmt(c.coingecko_range_at_publication.low, c.unit)} to ${fmt(c.coingecko_range_at_publication.high, c.unit)}`
    : fmt(c.coingecko_value_at_publication, c.unit);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-3 py-0.5 text-sm font-medium ${v.cls}`}>{v.label}</span>
        <span className="text-sm text-ink-soft">
          {c.token ? `${c.token.name ?? ""} (${c.token.symbol?.toUpperCase() ?? "?"})` : c.token_mention ?? "token not identified"} · {METRIC[c.metric] ?? c.metric.replaceAll("_", " ")}
          {c.period ? ` (${c.period})` : ""}
        </span>
      </div>
      <blockquote className="italic">&ldquo;{c.quote}&rdquo;</blockquote>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt>The text says</dt>
        <dd className="text-right font-semibold">{fmt(c.claimed_value, c.unit)}</dd>
        <dt>CoinGecko when it was published</dt>
        <dd className="text-right font-semibold">{then}</dd>
      </dl>
      <p className="text-sm text-ink-soft">{c.explanation}</p>
      <details className="text-xs text-ink-soft">
        <summary className="cursor-pointer">Details</summary>
        <div className="mt-2 flex flex-col gap-1">
          <p><strong>{tech.label}:</strong> {tech.help}</p>
          {c.difference && <p>Difference: {c.difference}</p>}
          <p>CoinGecko now (context only): {fmt(c.coingecko_value_now, c.unit)}</p>
          {c.evidence_strength && <p>Evidence {c.evidence_strength}.</p>}
          {c.edited_in_review && <p className="text-warn">This claim was edited by the person in review.</p>}
          {c.found_by_models?.length === 1 && <p className="text-warn">Found by one of the two models only.</p>}
          {(c.found_by_models?.length ?? 0) >= 2 && <p>Found by both models.</p>}
          {c.evidence_note && <p>{c.evidence_note}</p>}
        </div>
      </details>
    </div>
  );
}

export default function ReportPage(props: PageProps<"/report/[id]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-ink-soft">Loading report...</p>}>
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
  const s = r.summary;
  const s2 = r.steps.step2_alterations;
  const s3 = r.steps.step3_sources_and_authors;
  const h = headline(s);
  const notes = keepInMind(r);
  const notChecked = r.steps.step4_news_block.not_checkable;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <ReportNav entry={{ id, kind: "article", title: reportTitle(r.input.article_url, r.input.text), checked_at: r.created_at }} />
          <h1 className="text-3xl font-semibold">Claim check report</h1>
          <p className="text-ink-soft">
            This report checks the market numbers in a text against CoinGecko data at the time it was published. It
            describes the claims, never the person who wrote them.
          </p>
          <div className={`flex flex-col gap-3 rounded-2xl p-5 ${h.cls.split(" ")[0]}`}>
            <span className={`w-fit rounded-full bg-card px-3 py-0.5 text-sm font-semibold ${h.cls.split(" ")[1]}`}>{h.tag}</span>
            <p className="text-2xl font-semibold">{h.text}</p>
            {s.claims_checked > 0 && (
              <div className="flex h-2.5 overflow-hidden rounded-full bg-card" aria-hidden>
                <div className="bg-accent" style={{ flex: s.confirmed }} />
                <div className="bg-warn" style={{ flex: s.overstated + s.inaccurate + s.differs_from_coingecko + (s.differs_from_cited_source ?? 0) }} />
                <div className="bg-line" style={{ flex: s.inconclusive }} />
              </div>
            )}
          </div>
          <p className="font-mono text-xs text-ink-soft">
            Report {r.report_id} · created {when(r.created_at)} · published {when(r.input.published_at)}
            {r.input.author_handle ? ` · author ${r.input.author_handle}` : ""}
          </p>
        </header>

        {notes.length > 0 && (
          <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5">
            <h2 className="text-lg font-semibold">What to keep in mind</h2>
            <ul className="list-disc pl-5 text-sm">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
        )}

        {r.steps.step5_cross_check.claims.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Each number, checked</h2>
            {r.steps.step5_cross_check.claims.map((c) => <ClaimCard key={c.id} c={c} />)}
          </section>
        )}

        {notChecked.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">Not checked</h2>
            <p className="text-sm text-ink-soft">These statements have no market number we can compare, so we do not rate them.</p>
            {notChecked.map((n) => (
              <div key={n.quote} className="rounded-xl border border-line bg-card p-4 text-sm">
                <span className="rounded-full bg-line px-3 py-0.5 text-xs font-medium text-ink-soft">? {NOT_CHECKABLE[n.reason] ?? n.reason}</span>
                <p className="mt-2 italic">&ldquo;{n.quote}&rdquo;</p>
                {n.level_context && typeof n.level_context === "object" && "text" in n.level_context ? (
                  <p className="mt-1 text-ink-soft">{String((n.level_context as { text: string }).text)}</p>
                ) : null}
              </div>
            ))}
          </section>
        )}

        <details className="rounded-2xl border border-line bg-card p-5">
          <summary className="cursor-pointer font-medium">Text checked</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm">{r.input.text}</p>
          {r.input.article_url && (
            <p className="mt-2 text-sm">
              Link: {r.input.article_url}
              {r.input.text_source === "link" ? " (text read from this page by DAMMA)" : " (text pasted by the person)"}
            </p>
          )}
          {s3.article_page && (
            <div className="mt-3 flex flex-col gap-1 text-sm">
              <p className="font-medium">What the page declares</p>
              {s3.article_page.title && <p>Title: {s3.article_page.title}</p>}
              <p>Author(s): {s3.article_page.authors.join(", ") || "not declared"}</p>
              <p>Published: {s3.article_page.published_at ? new Date(s3.article_page.published_at).toUTCString() : "not declared"}</p>
              <p>{s3.article_page.external_links} link(s) to other sites in the body (listed under sources).</p>
              {s3.article_page.images.length > 0 && (
                <p className="text-ink-soft">
                  {s3.article_page.images.length} image(s) on the page, listed but not analyzed (no validated detector of edited or AI images is used):{" "}
                  {s3.article_page.images.map((im, i) => (
                    <a key={im.src} href={im.src} className="underline" target="_blank" rel="noreferrer">
                      {i + 1}{" "}
                    </a>
                  ))}
                </p>
              )}
            </div>
          )}
        </details>

        <details className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
          <summary className="cursor-pointer font-medium">How we checked, step by step</summary>
          <div className="mt-4 flex flex-col gap-4">
        <Section n={1} title="Claims found in the text">
          <p className="text-sm">
            {r.steps.step1_extraction.claims_found_by_model} numeric claim(s) found by {r.steps.step1_extraction.model}; {r.steps.step1_extraction.claims_after_review} kept
            after review ({r.steps.step1_extraction.claims_edited_in_review} edited by the person; contract address added by the person in{" "}
            {r.steps.step1_extraction.contract_addresses_added_in_review}). Every quote was checked to be in the text.
          </p>
        </Section>

        <Section n={2} title="Alterations and added content">
          <ul className="flex flex-col gap-2 text-sm">
            <li><Status s={s2.alteration.status} /> Comparison with the linked page: {s2.alteration.detail}</li>
            {s2.alteration.sentences_not_found.map((q) => <li key={q} className="pl-4 italic">Not on the page: &ldquo;{q}&rdquo;</li>)}
            {s2.alteration.numbers_not_found.length > 0 && <li className="pl-4">Numbers not on the page: {s2.alteration.numbers_not_found.join(", ")}</li>}
            <li><Status s={s2.out_of_context.status} /> Possibly out of context: {s2.out_of_context.detail}</li>
            {s2.out_of_context.flags.map((f) => <li key={f.quote} className="pl-4 italic">&ldquo;{f.quote}&rdquo;</li>)}
            {(s2.page_elements_ignored?.length ?? 0) > 0 && (
              <li className="text-ink-soft">
                Not part of the article, so not analyzed: {s2.page_elements_ignored.length} page element(s) such as ad markers, section labels and headlines of other articles.
              </li>
            )}
            <li>
              <Status s={s2.unsupported_conclusions.length ? "flagged" : "none_found"} /> Conclusions stated as fact without supporting data in the text:{" "}
              {s2.unsupported_conclusions.length || "none found"}
            </li>
            {s2.unsupported_conclusions.map((f) => <li key={f.quote} className="pl-4 italic">&ldquo;{f.quote}&rdquo;</li>)}
            <li><Status s={s2.earlier_sources.status} /> {s2.earlier_sources.detail}</li>
            <li><Status s={s2.ai_generation.status} /> {s2.ai_generation.detail}</li>
          </ul>
        </Section>

        <Section n={3} title="Sources and authors">
          <ul className="flex flex-col gap-2 text-sm">
            <li><Status s={s3.author.status} /> {s3.author.criterion}</li>
            <li>
              <Status s={s3.conflict_of_interest.status} /> Conflict of interest. {s3.conflict_of_interest.criterion}
            </li>
            {s3.conflict_of_interest.disclosures.map((d) => <li key={d.quote} className="pl-4 italic">{d.kind.replaceAll("_", " ")}: &ldquo;{d.quote}&rdquo;</li>)}
            <li><Status s={s3.byline.status} /> Byline. {s3.byline.detail}</li>
            {s3.byline_in_text && <li className="pl-4">Byline written in the text: {s3.byline_in_text.name}</li>}
            <li>
              <Status s={s3.people_and_organizations_quoted?.status ?? "not_checked"} /> People and organizations quoted:{" "}
              {s3.people_and_organizations_quoted?.detail ?? "not checked"}
            </li>
            {(s3.people_and_organizations_quoted?.attributed ?? []).map((a) => (
              <li key={a.quote + a.speaker} className="pl-4">
                <span className="font-medium">{a.speaker}</span>
                {a.role ? ` (${a.role})` : ""}
                {a.interested_source && <span className="ml-2"><Status s="interested_source" /></span>}: <span className="italic">&ldquo;{a.quote}&rdquo;</span>
              </li>
            ))}
            <li>Links in the text: {s3.sources.length === 0 ? "none" : ""}</li>
            {s3.sources.map((x) => (
              <li key={x.ref} className="pl-4">
                <Status s={x.type} /> {x.ref} ({x.criterion})
                {x.validity && (
                  <span className={x.validity.status === "no_longer_in_force" ? " text-warn" : " text-ink-soft"}>
                    {" "}In force: {x.validity.status === "in_force" ? "yes" : x.validity.status === "no_longer_in_force" ? "no" : "not checked"}.
                    {x.validity.source_url && <> Source: <a className="underline" href={x.validity.source_url}>official record</a>, checked {x.validity.checked_at}.</>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>

        {r.steps.step4_blocks && (
          <Section n={4} title="Thematic blocks, read together">
            {r.steps.step4_blocks.coverage && (
              <div className="rounded-xl border border-line p-3 text-sm">
                <p className="font-medium">What the blocks that ran can resolve</p>
                <p>{r.steps.step4_blocks.coverage.sentence}</p>
                {r.steps.step4_blocks.coverage.outside_blocks.count > 0 && (
                  <details className="mt-1 text-ink-soft">
                    <summary className="cursor-pointer">Outside the thematic blocks ({r.steps.step4_blocks.coverage.outside_blocks.count})</summary>
                    <ul className="mt-1 flex flex-col gap-1">
                      {r.steps.step4_blocks.coverage.outside_blocks.items.map((i) => (
                        <li key={i.quote}>
                          <span className="font-mono text-xs">[{i.topics.join(", ").replaceAll("_", " ")}]</span> &ldquo;{i.quote}&rdquo;
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
            <ul className="flex flex-col gap-1 text-sm">
              {r.steps.step4_blocks.synthesis.lines.map((l) => <li key={l}>{l}</li>)}
            </ul>
            <p className="text-sm">{r.steps.step4_blocks.synthesis.how_they_complement}</p>
            <ul className="text-xs text-ink-soft">
              {Object.entries(r.steps.step4_blocks.plan).filter(([, p]) => !p.run).map(([b, p]) => <li key={b}>{b} block did not run: {p.reason}.</li>)}
            </ul>
          </Section>
        )}

        {r.steps.step4_br_market_block && (
          <Section n={4} title="Brazilian market block: B3, Ibovespa, Selic and minimum wage">
            <ul className="flex flex-col gap-2 text-sm">
              {r.steps.step4_br_market_block.claims.map((c) => (
                <li key={c.metric + c.asset + c.claimed_value}>
                  <span className="font-medium">{c.verdict}:</span> &ldquo;{c.quote}&rdquo;
                  <span className="block pl-4 text-ink-soft">{c.detail} Source: {c.data_source}.</span>
                  {c.divergence && <span className="block pl-4 text-ink-soft">What diverges: {divergenceText(c.divergence)}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {r.steps.step4_reputational_block && (
          <Section n={4} title="Reputational block: track record">
            <p className="text-sm">{r.steps.step4_reputational_block.verdict}</p>
            <p className="text-xs text-ink-soft">{r.steps.step4_reputational_block.note} Counted on {r.steps.step4_reputational_block.as_of.slice(0, 10)}.</p>
          </Section>
        )}

        {r.steps.step4_journalistic_block && (
          <Section n={4} title="Journalistic block: factual statements">
            <p className="text-sm text-ink-soft">
              {r.steps.step4_journalistic_block.method ?? "General factual statements (market numbers are in the News block). Each one shows the source the text itself gives. Not checked against other sources in this version."}
            </p>
            {r.steps.step4_journalistic_block.summary && (
              <p className="text-sm">
                {r.steps.step4_journalistic_block.summary.supported} supported, {r.steps.step4_journalistic_block.summary.refuted} refuted,{" "}
                {r.steps.step4_journalistic_block.summary.conflicting_evidence_or_cherry_picking} conflicting, {r.steps.step4_journalistic_block.summary.insufficient_evidence} with insufficient evidence. No single score for the text.
              </p>
            )}
            {r.steps.step4_journalistic_block.facts.length === 0 && <p className="text-sm text-ink-soft">No factual statements found.</p>}
            <ul className="flex flex-col gap-2 text-sm">
              {r.steps.step4_journalistic_block.facts.filter((f) => !f.verdict || f.verdict !== "insufficient_evidence").map((f) => (
                <li key={f.id}>
                  <span className="font-medium">{f.id}{f.verdict ? ` · ${CF4[f.verdict] ?? f.verdict}` : ""}:</span> &ldquo;{f.quote}&rdquo;
                  <span className="block pl-4 text-ink-soft">Source in the text: {f.source_in_text ?? "none given"}</span>
                  {f.verdict && <span className="block pl-4 text-ink-soft">{f.detail}</span>}
                  {f.evidence?.map((e) => (
                    <span key={e.source + e.record} className="block pl-4 text-ink-soft">
                      Evidence (weight {e.weight}, official record, {e.position} publication): {e.source}, {e.record}.
                    </span>
                  ))}
                  {f.market_number_not_checked && <span className="block pl-4 text-warn">Has a market number that was not checked against data.</span>}
                </li>
              ))}
            </ul>
            {r.steps.step4_journalistic_block.facts.some((f) => f.verdict === "insufficient_evidence") && (
              <details className="text-sm text-ink-soft">
                <summary className="cursor-pointer">
                  Insufficient evidence, no official record in this version ({r.steps.step4_journalistic_block.facts.filter((f) => f.verdict === "insufficient_evidence").length})
                </summary>
                <ul className="mt-1 flex flex-col gap-1">
                  {r.steps.step4_journalistic_block.facts.filter((f) => f.verdict === "insufficient_evidence").map((f) => (
                    <li key={f.id}>
                      {f.id}: &ldquo;{f.quote}&rdquo; <span className="block pl-4">Source in the text: {f.source_in_text ?? "none given"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <ul className="text-xs text-ink-soft">
              {r.steps.step4_journalistic_block.not_run.map((x) => <li key={x.rule}>{x.rule} {x.name}: {x.reason}</li>)}
            </ul>
          </Section>
        )}

        {r.steps.step4_compliance_block && (
          <Section n={4} title="Compliance block: interests and persuasion">
            <ul className="flex flex-col gap-2 text-sm">
              {r.steps.step4_compliance_block.rules.map((x) => (
                <li key={x.rule}>
                  <span className="font-medium">{x.name}:</span> {x.result.replaceAll("_", " ")}
                  <span className="block pl-4 text-ink-soft">{x.detail}</span>
                  {x.quotes.slice(0, 3).map((q) => <span key={q} className="block pl-4 italic">&ldquo;{q}&rdquo;</span>)}
                </li>
              ))}
            </ul>
            <p className="text-xs text-ink-soft">{r.steps.step4_compliance_block.note} Basis: {r.steps.step4_compliance_block.basis}</p>
          </Section>
        )}

        <Section n={4} title="Statements not checked">
          {r.steps.step4_news_block.not_checkable.length === 0 && <p className="text-sm text-ink-soft">None.</p>}
          <ul className="flex flex-col gap-2 text-sm">
            {r.steps.step4_news_block.not_checkable.map((n) => (
              <li key={n.quote}>
                <span className="font-medium">{NOT_CHECKABLE[n.reason] ?? n.reason}:</span> &ldquo;{n.quote}&rdquo;
                {n.level_context && typeof n.level_context === "object" && "text" in n.level_context ? (
                  <span className="block pl-4 text-ink-soft">{String((n.level_context as { text: string }).text)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>

        <Section n={5} title="Cross-check with market data">
          <ul className="grid gap-1 text-xs text-ink-soft sm:grid-cols-2">
            {Object.entries(VERDICT).map(([k, v]) => <li key={k}><strong>{v.label}:</strong> {v.help}</li>)}
          </ul>
          <p className="text-sm">
            {s.claims_checked} claim(s) checked: {s.confirmed} confirmed, {s.overstated} overstated, {s.inaccurate} inaccurate,{" "}
            {s.differs_from_coingecko} differ from CoinGecko, {s.differs_from_cited_source ?? 0} differ from the source the text cites, {s.inconclusive} inconclusive (all blocks). {s.not_checkable} statement(s) could not be checked and{" "}
            {s.flags} sentence(s) were flagged. Each claim is shown above.
          </p>
        </Section>
          </div>
        </details>

        <details className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <summary className="cursor-pointer font-medium">Method, limitations and proof</summary>
          <p>{r.method}</p>
          <ul className="list-disc pl-5">{r.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="break-all font-mono text-xs text-ink-soft">
            SHA-256 of the canonical report JSON: {stored.sha256} · <a className="underline" href={`/api/report/${r.report_id}`}>raw JSON</a>
          </p>
        </details>

        <RegisterPanel reportId={r.report_id} sha256={stored.sha256} />
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {r.disclaimer}{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>
      </footer>
    </div>
  );
}
