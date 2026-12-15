"use client";

// Check a text: paste a post, extract its numeric claims and review them.
// Then steps 2 to 6 run on the server and the report page opens.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { METRICS, QUALIFIERS, expectedUnit, type Claim, type Metric, type Qualifier, type RejectedClaim } from "@/lib/claims/schema";
import { DammaLogo } from "@/components/DammaLogo";
import { useResetOnReturn } from "@/lib/ui/useResetOnReturn";

/** Same list as OFFICIAL_BR_METRICS (market-br/check.ts, server only). */
const isOfficialBrMetric = (m: string) => ["selic_target", "minimum_wage", "ipca_12m", "ipca_month"].includes(m);

const METRIC_LABEL: Record<Metric, string> = {
  price: "Price (USD)",
  price_change_pct: "Price change (%)",
  market_cap: "Market cap (USD)",
  volume_24h: "Volume 24h (USD)",
  pool_liquidity: "Pool liquidity (USD)",
};

const QUALIFIER_LABEL: Record<Qualifier, string> = {
  exact: "Exact number",
  approximate: "Approximate (about, nearly)",
  at_least: "Minimum (over, more than)",
  at_most: "Maximum (under, less than)",
};

interface ExtractResponse {
  claims: Claim[];
  rejected: RejectedClaim[];
  warnings: string[];
  not_checkable?: { quote: string; reason: string }[];
  model: string;
  extracted_at: string;
  blocks_preview?: {
    br_numbers: { quote: string; metric: string }[];
    compliance: { promotional: number; recommendations: number; conflict_of_interest: string };
  };
  error?: string;
}

interface ArticleResponse {
  final_url: string | null;
  title: string | null;
  authors: string[];
  published_at: string | null;
  site_name: string | null;
  text: string;
  links: { text: string; href: string }[];
  images: { src: string }[];
  warnings: string[];
  error?: string;
}

/** ISO time to the value a datetime-local field shows, in UTC (the field says UTC). */
const toUtcField = (iso: string) => iso.slice(0, 16);

const input = "w-full rounded-lg border border-line bg-card px-2 py-1 text-sm";

export default function CheckPage() {
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [publishedAt, setPublishedAt] = useState("");
  const [articleUrl, setArticleUrl] = useState("");
  const [article, setArticle] = useState<ArticleResponse | null>(null);
  const [articleText, setArticleText] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [reporting, setReporting] = useState(false);
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [meta, setMeta] = useState<Omit<ExtractResponse, "claims"> | null>(null);
  // Back from the report: the page comes back as it was, so free the buttons again.
  useResetOnReturn(() => {
    setReporting(false);
    setLoading(false);
    setReading(false);
  });

  async function readArticle() {
    setReading(true);
    setError(null);
    setClaims(null);
    setMeta(null);
    setArticle(null);
    try {
      const res = await fetch("/api/article", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: articleUrl.trim() }),
      });
      const data = (await res.json()) as ArticleResponse & { social?: boolean; front_page?: boolean };
      if (!res.ok) throw new Error(data.social || data.front_page ? data.error : `${data.error ?? `HTTP ${res.status}`} You can still paste the text in the text box.`);
      setArticle(data);
      setArticleText(data.text);
      setText(data.text);
      if (data.published_at) setPublishedAt(toUtcField(data.published_at));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  async function extract() {
    setLoading(true);
    setError(null);
    setClaims(null);
    setMeta(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as ExtractResponse;
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const { claims: found, ...rest } = data;
      setClaims(found);
      setMeta(rest);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function createReport() {
    if (!claims) return;
    setReporting(true);
    setError(null);
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text,
          claims,
          author_handle: author || null,
          // datetime-local has no zone: the field says UTC, so read it as UTC.
          published_at: publishedAt ? new Date(`${publishedAt}:00Z`).toISOString() : null,
          article_url: articleUrl || null,
          // Only when the text is exactly what DAMMA read from the link.
          text_source: article && text === articleText ? "link" : undefined,
        }),
      });
      const data = (await res.json()) as { report_id?: string; error?: string };
      if (!res.ok || !data.report_id) throw new Error(data.error ?? `HTTP ${res.status}`);
      router.push(`/report/${data.report_id}`);
    } catch (e) {
      setError((e as Error).message);
      setReporting(false);
    }
  }

  function update(i: number, patch: Partial<Claim>) {
    setClaims((cs) => cs && cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  function remove(i: number) {
    setClaims((cs) => cs && cs.filter((_, j) => j !== i).map((c, j) => ({ ...c, id: `c${j + 1}` })));
  }

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <h1 className="text-3xl font-semibold">Check a link</h1>
          <p className="text-ink-soft">
            Give the link of the content in English or Portuguese, or paste its text. We find its numeric market
            claims so you can review them before the check.
          </p>
        </header>

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <label className="text-sm font-medium">
            Content link
            <div className="mt-1 flex gap-2">
              <input
                value={articleUrl}
                onChange={(e) => setArticleUrl(e.target.value)}
                placeholder="https://"
                className={input}
              />
              <button
                onClick={readArticle}
                disabled={reading || !articleUrl.trim().startsWith("https://")}
                className="shrink-0 rounded-full bg-accent px-4 py-1 text-sm font-medium text-white disabled:opacity-50"
              >
                {reading ? "Reading the page..." : "Read the content"}
              </button>
            </div>
          </label>
          {article && (
            <div className="rounded-lg border border-line p-3 text-sm">
              <p className="font-medium">{article.title ?? "Untitled content"}</p>
              <p className="text-ink-soft">
                {[article.site_name, article.authors.join(", ") || null, article.published_at ? `${new Date(article.published_at).toUTCString()}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="text-ink-soft">
                {article.text.length.toLocaleString("en")} characters read from the page · {article.links.length} links in the body ·{" "}
                {article.images.length} images (listed, not analyzed)
              </p>
              {article.warnings.map((w) => (
                <p key={w} className="text-warn">{w}</p>
              ))}
              {text !== articleText && <p className="text-warn">You edited the text: the report will compare it with the page.</p>}
            </div>
          )}
          <p className="text-sm text-ink-soft">Or paste the text, if the site does not open:</p>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              // The link could not be read and the person is pasting: the old error no longer applies.
              if (!article) setError(null);
            }}
            rows={6}
            maxLength={15000}
            placeholder="Paste the text here"
            className="w-full rounded-lg border border-line p-3"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Author handle (optional)
              <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="@handle" className={input} />
            </label>
            <label className="text-sm">
              Published at (UTC)
              <span className="flex gap-2">
                <input type="datetime-local" value={publishedAt} onChange={(e) => setPublishedAt(e.target.value)} className={input} />
                {/* A comment pasted right after it was posted: the person sets the time, DAMMA never assumes it. */}
                <button type="button" onClick={() => setPublishedAt(toUtcField(new Date().toISOString()))} className="shrink-0 rounded-full border border-line px-3 text-xs">
                  Now
                </button>
              </span>
            </label>
          </div>
          <button
            onClick={extract}
            disabled={loading || !text.trim()}
            className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50"
          >
            {loading ? "Reading the text..." : "Find claims"}
          </button>
          {error && <p className="text-sm text-warn">{error}</p>}
        </section>

        {claims && (
          <section className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-semibold">Review the crypto market claims ({claims.length})</h2>
              {meta && <p className="font-mono text-xs text-ink-soft">Extracted by {meta.model}</p>}
            </div>

            <div className="rounded-2xl border border-line bg-card p-5 text-sm">
              <p className="font-medium">What the report will read</p>
              <ul className="mt-2 flex flex-col gap-1">
                <li>
                  <span className="font-medium">News block:</span>{" "}
                  {claims.length ? `${claims.length} crypto market number(s) to review below, checked against CoinGecko.` : "no crypto market number in this text."}
                </li>
                <li>
                  <span className="font-medium">Journalistic block:</span> always runs. Up to 5 factual statements with the source the text gives
                  {(meta?.blocks_preview?.br_numbers.filter((b) => isOfficialBrMetric(b.metric)).length ?? 0) > 0
                    ? `; ${meta?.blocks_preview?.br_numbers.filter((b) => isOfficialBrMetric(b.metric)).length} with an official record (Selic, minimum wage or IPCA) get a verdict.`
                    : "; a verdict only where an official record exists (Selic, minimum wage, IPCA)."}
                </li>
                {(meta?.blocks_preview?.br_numbers.length ?? 0) > 0 && (
                  <li>
                    <span className="font-medium">Brazilian market block:</span> {meta?.blocks_preview?.br_numbers.length} number(s) on Selic, minimum wage, IPCA, US dollar, B3 stocks or Ibovespa, checked against Banco Central and brapi.dev.
                  </li>
                )}
                <li>
                  <span className="font-medium">Compliance block:</span> always runs.{" "}
                  {meta?.blocks_preview
                    ? `Conflict of interest ${meta.blocks_preview.compliance.conflict_of_interest === "declared" ? "declared" : "not declared"}; ${meta.blocks_preview.compliance.promotional} sentence(s) with promotional, urgency or guarantee language; ${meta.blocks_preview.compliance.recommendations} buy or sell recommendation(s). Interested sources are listed in the report.`
                    : "Conflict of interest, interested sources, promotional language and buy or sell recommendations."}
                </li>
              </ul>
              <p className="mt-2 text-ink-soft">
                Each block has its own result in the report. There is no single score.
                {claims.length === 0 && <> Nothing to review here: click &ldquo;Check and create report&rdquo; below.</>}
              </p>
            </div>

            {(meta?.not_checkable?.length ?? 0) > 0 && (
              <div className="rounded-2xl border border-line bg-card p-5 text-sm">
                <p className="font-medium">Opinions, predictions and facts without a market number ({meta?.not_checkable?.length})</p>
                <p className="text-ink-soft">
                  Not rated. For a prediction about a token, the report shows the token&apos;s CoinGecko price when the report is made and whether the text cites a source.
                </p>
                <ul className="mt-2 flex flex-col gap-1">
                  {meta?.not_checkable?.map((n) => <li key={n.quote} className="italic">&ldquo;{n.quote}&rdquo;</li>)}
                </ul>
              </div>
            )}

            {claims.map((c, i) => (
              <div key={c.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <blockquote className="border-l-4 border-accent pl-3 italic">&ldquo;{c.quote}&rdquo;</blockquote>
                    {c.found_by?.length === 1 && (
                      <p className="text-sm text-warn">Only one of the two models found this. Check the number and the sign before keeping it.</p>
                    )}
                  </div>
                  <button onClick={() => remove(i)} className="text-sm text-warn underline">
                    Remove
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-sm">
                    Metric
                    <select
                      value={c.metric}
                      onChange={(e) => {
                        const metric = e.target.value as Metric;
                        update(i, { metric, unit: expectedUnit(metric) });
                      }}
                      className={input}
                    >
                      {METRICS.map((m) => (
                        <option key={m} value={m}>{METRIC_LABEL[m]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    Claimed value ({c.unit === "percent" ? "%" : "USD"})
                    <input
                      type="number"
                      step="any"
                      value={Number.isFinite(c.claimed_value) ? c.claimed_value : ""}
                      onChange={(e) => update(i, { claimed_value: e.target.valueAsNumber })}
                      className={input}
                    />
                  </label>
                  <label className="text-sm">
                    How the text states it
                    <select
                      value={c.qualifier ?? "exact"}
                      onChange={(e) => update(i, { qualifier: e.target.value as Qualifier })}
                      className={input}
                    >
                      {QUALIFIERS.map((q) => (
                        <option key={q} value={q}>{QUALIFIER_LABEL[q]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    Period
                    <input value={c.period ?? ""} onChange={(e) => update(i, { period: e.target.value || null })} placeholder="e.g. 24h" className={input} />
                  </label>
                  <label className="text-sm">
                    Token as written
                    <input value={c.token_mention ?? ""} onChange={(e) => update(i, { token_mention: e.target.value || null })} className={input} />
                  </label>
                  <label className="text-sm sm:col-span-2">
                    Contract address
                    <input
                      value={c.contract_address ?? ""}
                      onChange={(e) => update(i, { contract_address: e.target.value.trim() || null })}
                      placeholder="Needed to identify the token"
                      className={`${input} font-mono`}
                    />
                  </label>
                </div>
              </div>
            ))}

            {meta && (meta.rejected.length > 0 || meta.warnings.length > 0) && (
              <details className="rounded-2xl border border-line bg-card p-5 text-sm text-ink-soft">
                <summary>
                  Validation notes ({meta.rejected.length} discarded, {meta.warnings.length} fields cleared)
                </summary>
                <p className="mt-2">Anything the model returned that is not in the text is discarded or cleared.</p>
                <ul className="mt-2 list-disc pl-5">
                  {meta.rejected.map((r, i) => <li key={`r${i}`}>Discarded: {r.reason}</li>)}
                  {meta.warnings.map((w, i) => <li key={`w${i}`}>{w}</li>)}
                </ul>
              </details>
            )}

            <button
              onClick={createReport}
              disabled={reporting}
              className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50"
            >
              {reporting ? "Checking and writing the report..." : "Check and create report"}
            </button>
            {!publishedAt && claims.length > 0 && (
              <p className="text-sm text-warn">Without the publication time, every claim will be inconclusive.</p>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        Not investment advice. This report verifies factual claims against market data only.{" "}
        <a href="https://www.coingecko.com" className="underline">Data provided by CoinGecko</a>
      </footer>
    </div>
  );
}
