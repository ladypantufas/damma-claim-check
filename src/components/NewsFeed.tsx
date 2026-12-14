"use client";

// DAMMA News feed (14/12/2026, Bianca): real public content captured from Farcaster, inside the
// DAMMA account. Anyone calls @damma in the comments; DAMMA answers with the result and the
// content gets the DAMMA seal. Nobody connects their own wallet (rule of the project): checks and
// comments live only in this browser. Same storage as the former demo wallet, so earlier checks stay.

import { useEffect, useState } from "react";
import Link from "next/link";
import { FEED, callsDamma, linkOf, type FeedPost } from "@/lib/wallet/feed";
import { postSummary } from "@/lib/wallet/summary";
import { checkLink, checkText } from "@/lib/wallet/run";
import { rememberReport } from "@/lib/history";
import { useLang } from "@/lib/i18n";
import DammaSeal from "@/components/DammaSeal";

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

const hhmm = (iso: string) => iso.slice(11, 16) + " UTC";

export default function NewsFeed() {
  const [threads, setThreads] = useState<Threads>({});
  const { t } = useLang();

  useEffect(() => {
    // Browser storage only exists after hydration: read it on the next tick.
    queueMicrotask(() => {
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
    if (!callsDamma(text)) return save((th) => ({ ...th, [post.id]: [...(th[post.id] ?? []), mine] }));

    const placeholder: Comment = { who: "damma", text: t("Checking this content…", "Checando este conteúdo…"), at: now, pending: true };
    save((th) => ({ ...th, [post.id]: [...(th[post.id] ?? []), mine, placeholder] }));

    // The content's own text gets the report with three blocks; a shared link gets its own report.
    const url = linkOf(post);
    const [textRes, linkRes] = await Promise.allSettled([
      checkText(post.text, post.author),
      url ? checkLink(url, post.author) : Promise.resolve(null),
    ]);
    const reply: Comment = { who: "damma", text: "", at: new Date().toISOString() };
    if (textRes.status === "fulfilled") {
      reply.lines = postSummary(textRes.value.post);
      reply.post_report = textRes.value.report_id;
      rememberReport({ id: textRes.value.report_id, kind: "article", title: post.text.split("\n")[0].slice(0, 90), checked_at: reply.at });
    } else reply.error = `${t("Check failed", "A checagem falhou")}: ${(textRes.reason as Error).message}`;
    if (linkRes.status === "fulfilled" && linkRes.value) {
      reply.link_report = linkRes.value.report_id;
      rememberReport({ id: linkRes.value.report_id, kind: "article", title: linkRes.value.title ?? url ?? "", checked_at: reply.at });
      reply.link_note = t(
        `Read the linked page${linkRes.value.site ? ` (${linkRes.value.site})` : ""}: ${linkRes.value.claims} market number(s) found and checked.`,
        `Lemos a página do link${linkRes.value.site ? ` (${linkRes.value.site})` : ""}: ${linkRes.value.claims} número(s) de mercado encontrados e checados.`,
      );
    } else if (linkRes.status === "rejected") reply.link_note = `${t("Could not check the linked page", "Não foi possível checar a página do link")}: ${(linkRes.reason as Error).message}`;
    save((th) => ({ ...th, [post.id]: (th[post.id] ?? []).map((c) => (c === placeholder || (c.pending && c.at === now) ? reply : c)) }));
  }

  return (
    <div className="flex flex-col gap-4">
      {FEED.map((p) => (
        <ContentCard key={p.id} post={p} comments={threads[p.id] ?? []} onComment={(text) => comment(p, text)} />
      ))}
    </div>
  );
}

function ContentCard({ post, comments, onComment }: { post: FeedPost; comments: Comment[]; onComment: (t: string) => void }) {
  const [draft, setDraft] = useState("");
  const { t } = useLang();
  const busy = comments.some((c) => c.pending);
  const checked = comments.some((c) => c.who === "damma" && (c.post_report || c.link_report));
  return (
    <article className="rounded-2xl border border-line bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
        <span><span className="font-semibold text-foreground">@{post.author}</span> · /{post.channel}</span>
        <a href={post.cast_url} target="_blank" rel="noreferrer" className="underline">{post.age_at_capture} · {t("original", "original")}</a>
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
              <p className="text-xs font-semibold">{c.who === "damma" ? "DAMMA" : t("You", "Você")} <span className="font-normal text-ink-soft">· {hhmm(c.at)}</span></p>
              {c.who === "you" && <p>{c.text}</p>}
              {c.who === "damma" && (
                <>
                  {c.pending && <p className="text-ink-soft">{c.text}</p>}
                  {c.lines?.map((l, j) => <p key={j}>{l}</p>)}
                  {c.link_note && <p className="mt-1">{c.link_note}</p>}
                  {c.error && <p className="text-warn">{c.error}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.post_report && (
                      <Link href={`/report/${c.post_report}`} className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white">{t("Open the report", "Abrir o laudo")}</Link>
                    )}
                    {c.link_report && (
                      <Link href={`/report/${c.link_report}`} className="rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent">{t("Report of the link", "Laudo do link")}</Link>
                    )}
                  </div>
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
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t("Comment… type @damma to check this content", "Comente… digite @damma para checar este conteúdo")} className="flex-1 rounded-full border border-line bg-background px-3 py-1.5 text-sm" />
        <button disabled={busy || !draft.trim()} className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">{t("Send", "Enviar")}</button>
      </form>
      {!comments.length && (
        <button onClick={() => onComment("@damma")} className="mt-2 font-mono text-[11px] text-accent underline">{t("Quick: call @damma", "Atalho: chamar @damma")}</button>
      )}
    </article>
  );
}
