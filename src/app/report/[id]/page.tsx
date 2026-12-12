// Public report page (DAMMA step 6). Written for someone with no context:
// plain summary first, then the five steps in order, then method and limits.

import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadReport } from "@/lib/report/store";
import type { StoredReport } from "@/lib/report/build";

type Report = StoredReport["report"];
type CheckedClaim = Report["steps"]["step5_cross_check"]["claims"][number];

const VERDICT: Record<string, { label: string; help: string; cls: string }> = {
  confirmed: { label: "Confirmed", help: "Matches CoinGecko data within the tolerance.", cls: "bg-accent-soft text-accent" },
  overstated: { label: "Overstated", help: "Outside the tolerance, in the direction that favors the text's story.", cls: "bg-warn-soft text-warn" },
  inaccurate: { label: "Inaccurate", help: "Outside the tolerance.", cls: "bg-warn-soft text-warn" },
  differs_from_coingecko: { label: "Differs from CoinGecko", help: "Volume differs between data sources; this is not called an error.", cls: "bg-line text-foreground" },
  inconclusive: { label: "Inconclusive", help: "The method could not decide. The reason is shown.", cls: "bg-line text-ink-soft" },
};

const NOT_CHECKABLE: Record<string, string> = {
  opinion_or_prediction: "Opinion or prediction",
  non_numeric_fact: "Fact without a market number",
  derivatives_market: "Derivatives market (not comparable with spot data)",
  price_level_analysis: "Chart level (support, resistance or target)",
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
  const v = VERDICT[c.verdict] ?? VERDICT.inconclusive;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-3 py-0.5 text-sm font-medium ${v.cls}`}>{v.label}</span>
        {c.evidence_strength && <span className="font-mono text-xs text-ink-soft">evidence {c.evidence_strength}</span>}
        {c.edited_in_review && <span className="font-mono text-xs text-warn">edited in review</span>}
      </div>
      <blockquote className="border-l-4 border-accent pl-3 italic">&ldquo;{c.quote}&rdquo;</blockquote>
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        <dt className="text-ink-soft">Token</dt>
        <dd>{c.token ? `${c.token.name ?? ""} (${c.token.symbol?.toUpperCase() ?? "?"})` : c.token_mention ?? "not identified"}</dd>
        <dt className="text-ink-soft">The text says</dt>
        <dd>
          {c.metric.replaceAll("_", " ")}: {fmt(c.claimed_value, c.unit)} {c.period ? `(${c.period})` : ""}
        </dd>
        <dt className="text-ink-soft">CoinGecko at publication</dt>
        <dd>
          {c.coingecko_range_at_publication
            ? `${fmt(c.coingecko_range_at_publication.low, c.unit)} to ${fmt(c.coingecko_range_at_publication.high, c.unit)}`
            : fmt(c.coingecko_value_at_publication, c.unit)}
          {c.difference ? ` (difference ${c.difference})` : ""}
        </dd>
        <dt className="text-ink-soft">CoinGecko now (context only)</dt>
        <dd>{fmt(c.coingecko_value_now, c.unit)}</dd>
      </dl>
      <p className="text-sm">{c.explanation}</p>
      {c.evidence_note && <p className="text-xs text-ink-soft">{c.evidence_note}</p>}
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
  const r = stored.report;
  const s = r.summary;
  const s2 = r.steps.step2_alterations;
  const s3 = r.steps.step3_sources_and_authors;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <Link href="/" className="font-mono text-xs uppercase tracking-[0.2em] text-accent">DAMMA Claim Check</Link>
          <h1 className="text-3xl font-semibold">Claim check report</h1>
          <p className="text-ink-soft">
            This report checks the market numbers in a text against CoinGecko data at the time it was published. It
            describes the claims, never the person who wrote them.
          </p>
          <p className="rounded-xl bg-accent-soft p-4">
            <strong>{s.claims_checked}</strong> claim(s) checked: {s.confirmed} confirmed, {s.overstated} overstated, {s.inaccurate} inaccurate,{" "}
            {s.differs_from_coingecko} differ from CoinGecko, {s.inconclusive} inconclusive. {s.not_checkable} statement(s) could not be checked and{" "}
            {s.flags} sentence(s) were flagged.
          </p>
          <p className="font-mono text-xs text-ink-soft">
            Report {r.report_id} · created {when(r.created_at)} · published {when(r.input.published_at)}
            {r.input.author_handle ? ` · author ${r.input.author_handle}` : ""}
          </p>
        </header>

        <details className="rounded-2xl border border-line bg-card p-5">
          <summary className="cursor-pointer font-medium">Text checked</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm">{r.input.text}</p>
          {r.input.article_url && <p className="mt-2 text-sm">Link: {r.input.article_url}</p>}
        </details>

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
            {s3.sources.map((x) => <li key={x.ref} className="pl-4"><Status s={x.type} /> {x.ref} ({x.criterion})</li>)}
          </ul>
        </Section>

        <Section n={4} title="News block: statements not checked">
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

        <Section n={5} title="Cross-check with CoinGecko data">
          <ul className="grid gap-1 text-xs text-ink-soft sm:grid-cols-2">
            {Object.entries(VERDICT).map(([k, v]) => <li key={k}><strong>{v.label}:</strong> {v.help}</li>)}
          </ul>
          {r.steps.step5_cross_check.claims.length === 0 && <p className="text-sm text-ink-soft">No claims to check.</p>}
          {r.steps.step5_cross_check.claims.map((c) => <ClaimCard key={c.id} c={c} />)}
        </Section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <h2 className="text-lg font-semibold">Method and limitations</h2>
          <p>{r.method}</p>
          <ul className="list-disc pl-5">{r.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="break-all font-mono text-xs text-ink-soft">
            SHA-256 of the canonical report JSON: {stored.sha256} · <a className="underline" href={`/api/report/${r.report_id}`}>raw JSON</a>
          </p>
        </section>
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {r.disclaimer}{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>
      </footer>
    </div>
  );
}
