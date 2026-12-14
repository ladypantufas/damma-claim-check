"use client";

// Demo wallet: shows how ANY wallet can plug DAMMA into its News tab.
// News = real public Farcaster casts (captured, linked). A comment with @damma runs the
// existing checks and DAMMA answers with a short summary and a link to the report.
// Comments live only in this browser. Devnet demo, no funds.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Keypair } from "@solana/web3.js";
import { FEED, CAPTURED_AT, CAPTURE_SOURCE, callsDamma, linkOf, type FeedPost } from "@/lib/wallet/feed";
import { postSummary } from "@/lib/wallet/summary";
import { accountUrl, checkLink, checkText } from "@/lib/wallet/run";
import { rememberReport } from "@/lib/history";
import DammaSeal from "@/components/DammaSeal";

const WALLET_KEY = "damma-wallet-devnet"; // same key as the Solana registration panel
const THREAD_KEY = "damma-wallet-news-v1";

interface Comment {
  who: "you" | "damma";
  text: string;
  at: string;
  lines?: string[];
  post_report?: string | null;
  link_report?: string | null;
  link_note?: string | null;
  pending?: boolean;
  error?: string;
}
type Threads = Record<string, Comment[]>;
type Tab = "home" | "news" | "activity";

function walletAddress(): string {
  const saved = localStorage.getItem(WALLET_KEY);
  if (saved) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved) as number[])).publicKey.toBase58();
  const k = Keypair.generate();
  localStorage.setItem(WALLET_KEY, JSON.stringify(Array.from(k.secretKey)));
  return k.publicKey.toBase58();
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const hhmm = (iso: string) => iso.slice(11, 16) + " UTC";

export default function WalletPage() {
  const [tab, setTab] = useState<Tab>("news");
  const [address, setAddress] = useState<string | null>(null);
  const [threads, setThreads] = useState<Threads>({});

  useEffect(() => {
    // Browser storage only exists after hydration: read it on the next tick.
    queueMicrotask(() => {
      setAddress(walletAddress());
      try {
        setThreads(JSON.parse(localStorage.getItem(THREAD_KEY) ?? "{}"));
      } catch {}
    });
  }, []);

  function save(update: (t: Threads) => Threads) {
    setThreads((prev) => {
      const next = update(prev);
      localStorage.setItem(THREAD_KEY, JSON.stringify(next));
      return next;
    });
  }

  async function comment(post: FeedPost, text: string) {
    const now = new Date().toISOString();
    const mine: Comment = { who: "you", text, at: now };
    if (!callsDamma(text)) return save((t) => ({ ...t, [post.id]: [...(t[post.id] ?? []), mine] }));

    const placeholder: Comment = { who: "damma", text: "Checking this content…", at: now, pending: true };
    save((t) => ({ ...t, [post.id]: [...(t[post.id] ?? []), mine, placeholder] }));

    // Check everything: the post's own text, and the link it shares (full report).
    const url = linkOf(post);
    const [postRes, linkRes] = await Promise.allSettled([
      checkText(post.text, post.author), // the post gets the full report with three blocks (14/12/2026)
      url ? checkLink(url, post.author) : Promise.resolve(null),
    ]);
    const reply: Comment = { who: "damma", text: "", at: new Date().toISOString() };
    if (postRes.status === "fulfilled") {
      reply.lines = postSummary(postRes.value.post);
      reply.post_report = postRes.value.report_id;
      // The check goes to My reports at once, so the DAMMA seal leads to it (14/12/2026).
      rememberReport({ id: postRes.value.report_id, kind: "article", title: post.text.split("\n")[0].slice(0, 90), checked_at: reply.at });
    } else reply.error = `Check failed: ${(postRes.reason as Error).message}`;
    if (linkRes.status === "fulfilled" && linkRes.value) {
      reply.link_report = linkRes.value.report_id;
      rememberReport({ id: linkRes.value.report_id, kind: "article", title: linkRes.value.title ?? url ?? "", checked_at: reply.at });
      reply.link_note = `Read the linked page${linkRes.value.site ? ` (${linkRes.value.site})` : ""}: ${linkRes.value.claims} market ${linkRes.value.claims === 1 ? "claim" : "claims"} found and checked.`;
    } else if (linkRes.status === "rejected") reply.link_note = `Could not check the linked page: ${(linkRes.reason as Error).message}`;
    reply.text = reply.post_report || reply.link_report ? "Report ready." : "Done.";
    save((t) => ({ ...t, [post.id]: (t[post.id] ?? []).map((c) => (c === placeholder || (c.pending && c.at === now) ? reply : c)) }));
  }

  const checks = FEED.flatMap((p) => (threads[p.id] ?? []).filter((c) => c.who === "damma" && !c.pending).map((c) => ({ post: p, c })));

  return (
    <div className="flex flex-1 justify-center bg-[#e9e4db] px-3 py-6">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-[2rem] border border-line bg-background shadow-xl">
        <header className="bg-foreground px-5 pb-5 pt-6 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-accent font-mono text-sm">D</div>
              <div>
                <p className="text-sm font-semibold">Demo Wallet</p>
                <p className="font-mono text-xs text-white/60">{address ? short(address) : "…"}</p>
              </div>
            </div>
            <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider">devnet</span>
          </div>
          <p className="mt-4 text-xs text-white/70">Any wallet can add DAMMA to its news feed. This one is a demo: no funds, devnet only.</p>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-4">
          {tab === "home" && (
            <section className="flex flex-col gap-3 text-sm">
              <div className="rounded-2xl border border-line bg-card p-4">
                <p className="font-semibold">How DAMMA works here</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-soft">
                  <li>Open News and pick any content.</li>
                  <li>Reply with <span className="font-mono text-accent">@damma</span>.</li>
                  <li>DAMMA checks the content and the link it shares, against public data.</li>
                  <li>Open the report: it can be registered on Solana and verified by anyone.</li>
                </ol>
              </div>
              <button onClick={() => setTab("news")} className="rounded-full bg-accent px-5 py-2 font-medium text-white">Go to News</button>
            </section>
          )}

          {tab === "news" && (
            <section className="flex flex-col gap-4">
              <p className="rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent">
                Real public content from {CAPTURE_SOURCE}, captured on {CAPTURED_AT.slice(0, 10)}. Each one links to the original.
              </p>
              {FEED.map((p) => (
                <PostCard key={p.id} post={p} comments={threads[p.id] ?? []} onComment={(t) => comment(p, t)} />
              ))}
            </section>
          )}

          {tab === "activity" && (
            <section className="flex flex-col gap-3 text-sm">
              {checks.length === 0 && <p className="text-ink-soft">No DAMMA checks yet. Reply @damma to any content in News.</p>}
              {checks.map(({ post, c }, i) => (
                <Link key={i} href={accountUrl(c.post_report ?? null, c.link_report ?? null)} className="rounded-2xl border border-line bg-card p-3">
                  <p className="font-medium">@{post.author}: {post.text.split("\n")[0].slice(0, 80)}</p>
                  <p className="text-xs text-ink-soft">Checked at {hhmm(c.at)} · open in DAMMA</p>
                </Link>
              ))}
            </section>
          )}

          <p className="mt-auto pt-2 text-center text-[11px] text-ink-soft">
            Not investment advice. DAMMA verifies factual claims against public data only.{" "}
            <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="underline">Data provided by CoinGecko</a>.
          </p>
        </main>

        <nav className="grid grid-cols-3 border-t border-line bg-card text-xs">
          {(["home", "news", "activity"] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`py-3 capitalize ${tab === t ? "font-semibold text-accent" : "text-ink-soft"}`}>
              {t}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

function PostCard({ post, comments, onComment }: { post: FeedPost; comments: Comment[]; onComment: (t: string) => void }) {
  const [draft, setDraft] = useState("");
  const busy = comments.some((c) => c.pending);
  const checked = comments.some((c) => c.who === "damma" && (c.post_report || c.link_report));
  return (
    <article className="rounded-2xl border border-line bg-card p-4 text-sm">
      <div className="flex items-center justify-between text-xs text-ink-soft">
        <span><span className="font-semibold text-foreground">@{post.author}</span> in /{post.channel}</span>
        <a href={post.cast_url} target="_blank" rel="noreferrer" className="underline">{post.age_at_capture} · original</a>
      </div>
      {checked && <DammaSeal className="mt-2" />}
      <p className="mt-2 whitespace-pre-line">{post.text}</p>
      {post.link && (
        <a href={post.link} target="_blank" rel="noreferrer" className="mt-2 block truncate rounded-lg border border-line px-3 py-2 font-mono text-xs text-accent">
          {post.link.replace(/^https?:\/\//, "")}
        </a>
      )}

      {comments.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
          {comments.map((c, i) => (
            <li key={i} className={c.who === "damma" ? "rounded-xl bg-accent-soft p-3" : ""}>
              <p className="text-xs font-semibold">{c.who === "damma" ? "DAMMA" : "You"} <span className="font-normal text-ink-soft">· {hhmm(c.at)}</span></p>
              {c.who === "you" && <p>{c.text}</p>}
              {c.who === "damma" && (
                <>
                  {c.pending && <p className="text-ink-soft">{c.text}</p>}
                  {c.lines?.map((l, j) => <p key={j}>{l}</p>)}
                  {c.link_note && <p className="mt-1">{c.link_note}</p>}
                  {c.error && <p className="text-warn">{c.error}</p>}
                  {(c.post_report || c.link_report) && (
                    <Link href={accountUrl(c.post_report ?? null, c.link_report ?? null)} className="mt-2 inline-block rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white">
                      Open report in DAMMA
                    </Link>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim() || busy) return;
          onComment(draft.trim());
          setDraft("");
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Reply… type @damma to check this content" className="flex-1 rounded-full border border-line bg-background px-3 py-1.5 text-sm" />
        <button disabled={busy || !draft.trim()} className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Send</button>
      </form>
      {!comments.length && (
        <button onClick={() => onComment("@damma")} className="mt-2 font-mono text-[11px] text-accent underline">Quick: ask @damma</button>
      )}
    </article>
  );
}
