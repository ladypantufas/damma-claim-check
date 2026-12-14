"use client";

// Check a post: paste a short post of any asset (insider trades, stocks, crypto).
// Rules and public data only; the result shows here, with its SHA-256.

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PostReport, Verdict } from "@/lib/post/check";
import RegisterPanel from "@/components/RegisterPanel";
import { DammaLogo } from "@/components/DammaLogo";
import ReportNav from "@/components/ReportNav";
import { reportTitle } from "@/lib/history";

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  consistent: { label: "Matches the data", cls: "bg-accent-soft text-accent" },
  inaccurate: { label: "Differs from the data", cls: "bg-warn-soft text-warn" },
  imprecise: { label: "Imprecise", cls: "bg-warn-soft text-warn" },
  misleading: { label: "Misleading", cls: "bg-warn-soft text-warn" },
  not_checked: { label: "Not checked", cls: "bg-line text-ink-soft" },
};
const money = (n: number | null) => (n === null ? "n/a" : `$${n.toLocaleString("en", { maximumFractionDigits: n < 1 ? 8 : 0 })}`);

export default function PostPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r, setR] = useState<(PostReport & { saved?: boolean }) | null>(null);
  const [author, setAuthor] = useState("");

  // A saved report opens by its link: /post?id=<report id>.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    fetch(`/api/post?id=${encodeURIComponent(id)}`)
      .then((res) => res.json())
      .then((d) => (d.error ? setError(d.error) : (setR(d), setText(d.text), setAuthor(d.author_handle ? `@${d.author_handle}` : ""))))
      .catch((e) => setError((e as Error).message));
  }, []);

  async function run() {
    setLoading(true);
    setError(null);
    setR(null);
    try {
      const res = await fetch("/api/post", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, author_handle: author || null }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setR(data);
      if (data.saved) window.history.replaceState(null, "", `/post?id=${data.report_id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <h1 className="text-3xl font-semibold">Check a post</h1>
          <p className="text-ink-soft">
            Paste a post you saw: an insider trade, a stock move, a token tip. We check it against SEC filings, Tesouro Direto rates, Banco Central data, daily prices and
            CoinGecko, and mark promotional language. For a full article, use <Link href="/check" className="underline">Check a text</Link>.
          </p>
        </header>

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={3000} placeholder="Paste the post here" className="w-full rounded-lg border border-line p-3" />
          <label className="text-sm">
            Author handle (optional): if it is the project&apos;s own account, the report says so
            <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="@handle" className="mt-1 w-full rounded-lg border border-line bg-card px-2 py-1 text-sm" />
          </label>
          <button onClick={run} disabled={loading || !text.trim()} className="self-start rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
            {loading ? "Checking..." : "Check with DAMMA"}
          </button>
          {error && <p className="text-sm text-warn">{error}</p>}
        </section>

        {r && (
          <>
            {r.filing && (
              <section className="rounded-2xl border border-line bg-card p-5 text-sm">
                <h2 className="text-lg font-semibold">SEC filing</h2>
                <p>
                  {r.filing.filer}, {r.filing.form} <a href={r.filing.url} className="underline">{r.filing.accession}</a>: positions on {r.filing.period}, filed {r.filing.filing_date} ({r.filing.days_after_quarter_end} days later). Compared with the previous 13F ({r.filing.previous_period ?? "none"}).
                </p>
              </section>
            )}

            {r.stock_claims.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Claims checked</h2>
                {r.stock_claims.map((c) => (
                  <div key={c.quote} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${VERDICT[c.verdict].cls}`}>{VERDICT[c.verdict].label}</span>
                    <p className="mt-2 italic">&ldquo;{c.quote}&rdquo;</p>
                    <p className="mt-1 text-ink-soft">{c.detail}</p>
                  </div>
                ))}
              </section>
            )}

            {r.br_bonds?.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Brazilian Treasury bonds</h2>
                {r.br_bonds.map((c, i) => (
                  <div key={`${i}-${c.quote}`} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${VERDICT[c.verdict].cls}`}>{VERDICT[c.verdict].label}</span>
                    <p className="mt-2 italic">&ldquo;{c.quote}&rdquo;</p>
                    <p className="mt-1 text-ink-soft">{c.detail}</p>
                  </div>
                ))}
              </section>
            )}

            {r.tokens.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Tokens</h2>
                {r.tokens.map((t) => (
                  <div key={t.ticker} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <p className="font-medium">${t.ticker}{t.name ? ` (${t.name})` : ""}: {t.status === "identified" ? "identified" : t.status === "ambiguous" ? "more than one token" : "not found"}</p>
                    <p className="text-ink-soft">{t.how}</p>
                    {t.token && (
                      <ul className="mt-2 flex flex-col gap-0.5">
                        <li>Contract or id: <span className="font-mono text-xs">{t.token.ref}</span></li>
                        {t.token.liquidity_usd !== null && <li>Pool liquidity: {money(t.token.liquidity_usd)} · 24h volume: {money(t.token.volume_24h_usd)}</li>}
                        <li>Price now: {t.price_now_usd === null ? "CoinGecko has no price for the last hour" : money(t.price_now_usd)}</li>
                        <li>Official website on CoinGecko: {t.official?.websites.length ? t.official.websites.join(", ") : "none listed"}</li>
                        <li>Official X on CoinGecko: {t.official?.twitter ? `@${t.official.twitter}` : "none listed"}</li>
                        <li>Telegram, team activity and contract safety: not checked in this version.</li>
                      </ul>
                    )}
                    {t.status === "ambiguous" && (
                      <ul className="mt-2 flex flex-col gap-0.5">
                        {t.candidates.map((c) => (
                          <li key={c.ref}><span className="font-mono text-xs">{c.ref}</span> · {c.name} · liquidity {money(c.liquidity_usd)} · 24h volume {money(c.volume_24h_usd)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </section>
            )}

            {r.market_claims?.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Market numbers in the post</h2>
                {r.market_claims.map((c) => (
                  <div key={c.id} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${c.verdict === "confirmed" ? VERDICT.consistent.cls : c.verdict === "inconclusive" ? VERDICT.not_checked.cls : VERDICT.inaccurate.cls}`}>
                      {c.verdict === "confirmed" ? "Matches CoinGecko" : c.verdict === "inconclusive" ? "Inconclusive" : "Differs from CoinGecko"}
                    </span>
                    <p className="mt-2 italic">&ldquo;{c.quote}&rdquo;</p>
                    <p className="mt-1 text-ink-soft">{c.metric}: claimed {money(c.claimed_value)}, CoinGecko {money(c.coingecko_value_at_publication)}. {c.explanation}</p>
                  </div>
                ))}
              </section>
            )}

            {r.targets?.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Price targets (predictions)</h2>
                <p className="text-sm text-ink-soft">A target cannot be confirmed or denied today. It is recorded with today&apos;s price, to be compared at its deadline.</p>
                {r.targets.map((t) => (
                  <div key={t.quote} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <p className="italic">&ldquo;{t.quote}&rdquo;</p>
                    <p className="mt-1 text-ink-soft">
                      Target {money(t.target)} for ${t.ticker} · deadline {t.deadline ?? "not given"}{t.deadline_text ? ` ("${t.deadline_text}")` : ""} · price at the check {money(t.price_at_check_usd)}
                    </p>
                  </div>
                ))}
              </section>
            )}

            {(r.risk_signals?.length > 0 || r.conflict_of_interest) && (
              <section className="rounded-2xl border border-line bg-card p-5 text-sm">
                <h2 className="text-lg font-semibold">Sources, author and risk signals</h2>
                <ul className="list-disc pl-5">
                  {r.conflict_of_interest?.interested_source && <li className="text-warn">Interested source: {r.conflict_of_interest.interested_source}</li>}
                  <li>
                    Conflict of interest: {r.conflict_of_interest?.status === "declared" ? `declared (${r.conflict_of_interest.disclosures.map((d) => d.kind.replace(/_/g, " ")).join(", ")})` : r.conflict_of_interest?.status === "not_declared" ? "the post does not say whether the author holds or was paid to promote it" : "not applicable"}.
                  </li>
                  {r.risk_signals?.map((s) => <li key={s.ticker + s.signal}>${s.ticker}: {s.detail}</li>)}
                </ul>
                <p className="mt-2 text-xs text-ink-soft">Signals, not verdicts. Thresholds (pool under 30 days, liquidity under $100,000) are estimates.</p>
              </section>
            )}

            {r.links.length > 0 && (
              <section className="rounded-2xl border border-line bg-card p-5 text-sm">
                <h2 className="text-lg font-semibold">Links in the post</h2>
                <ul>{r.links.map((l) => <li key={l.url}>{l.url}: {l.official_match === null ? "not compared" : l.official_match ? "official (listed on CoinGecko)" : "NOT among the official links on CoinGecko"}</li>)}</ul>
              </section>
            )}

            {r.promotional.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold">Promotional, urgency and guarantee language, no source</h2>
                <p className="text-sm text-ink-soft">Judgments like these cannot be checked, so they are never rated.</p>
                {r.promotional.map((p) => (
                  <div key={p.quote} className="rounded-xl border border-line bg-card p-4 text-sm">
                    <p className="italic">&ldquo;{p.quote}&rdquo;</p>
                    <p className="mt-1 text-ink-soft">{(p.kinds ?? []).join(" · ")}: {p.words.join(", ")}</p>
                  </div>
                ))}
              </section>
            )}

            {r.notes.length > 0 && (
              <section className="rounded-2xl border border-line bg-card p-5 text-sm">
                <h2 className="text-lg font-semibold">What to keep in mind</h2>
                <ul className="list-disc pl-5">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              </section>
            )}

            {!r.filing && !r.stock_claims.length && !r.br_bonds?.length && !r.tokens.length && !r.promotional.length && !r.market_claims?.length && !r.targets?.length && (
              <p className="rounded-2xl border border-line bg-card p-5 text-ink-soft">Nothing in this post that DAMMA can check in this version.</p>
            )}

            <p className="font-mono text-xs text-ink-soft">Report {r.report_id}{r.saved ? "" : " (not saved)"} · checked {r.created_at} · {r.version} · SHA-256 {r.sha256} · {r.data_sources.length} data queries</p>
            {r.saved && <RegisterPanel reportId={r.report_id} sha256={r.sha256} />}
            {r.saved && <ReportNav entry={{ id: r.report_id, kind: "post", title: reportTitle(null, text), checked_at: r.created_at }} />}
          </>
        )}
      </main>
      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        Not investment advice. Sources: SEC EDGAR, brapi.dev, Tesouro Transparente, Banco Central do Brasil (SGS, Focus), <a href="https://www.coingecko.com" className="underline">data provided by CoinGecko</a>.
      </footer>
    </div>
  );
}
