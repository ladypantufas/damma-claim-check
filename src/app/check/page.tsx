"use client";

// Check a text: paste a post, extract its numeric claims and review them.
// Then steps 2 to 6 run on the server and the report page opens.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { METRICS, QUALIFIERS, expectedUnit, type Claim, type Metric, type Qualifier, type RejectedClaim } from "@/lib/claims/schema";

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
  model: string;
  extracted_at: string;
  error?: string;
}

const input = "w-full rounded-lg border border-line bg-card px-2 py-1 text-sm";

export default function CheckPage() {
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [publishedAt, setPublishedAt] = useState("");
  const [articleUrl, setArticleUrl] = useState("");
  const [reporting, setReporting] = useState(false);
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [meta, setMeta] = useState<Omit<ExtractResponse, "claims"> | null>(null);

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
          <Link href="/" className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
            DAMMA Wallet
          </Link>
          <h1 className="text-3xl font-semibold">Check a text</h1>
          <p className="text-ink-soft">
            Paste a post or article in English or Portuguese. We find its numeric market claims so you can
            review them before the check.
          </p>
        </header>

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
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
              <input type="datetime-local" value={publishedAt} onChange={(e) => setPublishedAt(e.target.value)} className={input} />
            </label>
            <label className="text-sm sm:col-span-2">
              Article link (optional, to compare the text with the original page)
              <input value={articleUrl} onChange={(e) => setArticleUrl(e.target.value)} placeholder="https://" className={input} />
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
              <h2 className="text-xl font-semibold">Review the claims ({claims.length})</h2>
              {meta && <p className="font-mono text-xs text-ink-soft">Extracted by {meta.model}</p>}
            </div>

            {claims.length === 0 && (
              <p className="rounded-2xl border border-line bg-card p-5 text-ink-soft">
                No numeric market claims found in this text.
              </p>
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
