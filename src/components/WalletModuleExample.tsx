// Server component: reads the example report.
import { EXAMPLE_REPORT_ID } from "@/lib/demo";
import { loadReport } from "@/lib/report/store";
import { isPostReport } from "@/lib/post/store";
import { headline } from "@/lib/report/view";
import { reportTitle } from "@/lib/history";
import { T } from "@/lib/i18n";
import DammaSeal from "@/components/DammaSeal";

// How DAMMA would look in a partner wallet's News tab (14/12/2026, Bianca): someone calls @damma
// in the comments and DAMMA answers with the result and its seal. Generic frame, no wallet brand.
// The content and the result are the real example report; the reader's comment is an
// illustration and says so.
export default async function WalletModuleExample() {
  let stored = null;
  try {
    stored = await loadReport(EXAMPLE_REPORT_ID);
  } catch {
    return null; // no database: the home still works without the showcase
  }
  if (!stored || isPostReport(stored.report)) return null;
  const r = stored.report;
  let source = "";
  try {
    source = r.input.article_url ? new URL(r.input.article_url).hostname.replace(/^www\./, "") : "";
  } catch {}
  const h = headline(r);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold"><T en="How it looks in a partner wallet" pt="Como fica numa carteira parceira" /></h2>
        <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent"><T en="Proposal" pt="Proposta" /></span>
      </div>
      <div className="mx-auto w-full max-w-sm rounded-[2rem] border-4 border-foreground bg-foreground p-2">
      <div className="flex flex-col gap-3 rounded-[1.6rem] bg-petrol p-4 text-sm text-white">
      <p className="text-xs font-semibold uppercase tracking-wider text-white/60">News</p>
      <div className="flex flex-col gap-3 rounded-2xl bg-[#0b3337] p-4">
        <p className="text-xs text-white/60">{source || "News"}</p>
        <p className="font-semibold leading-snug">{r.steps.step3_sources_and_authors.article_page?.title ?? reportTitle(r.input.article_url, r.input.text)}</p>
        <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
          <p className="text-xs">
            <span className="font-semibold">@leitora</span> <span className="text-white/50">(<T en="example comment" pt="comentário de exemplo" />)</span>
          </p>
          <p><span className="font-mono text-[#f5b8b3]">@damma</span> <T en="does this add up?" pt="isso confere?" /></p>
          <div className="flex flex-col gap-2 rounded-xl bg-paper p-3 text-foreground">
            <p className="text-xs font-semibold">DAMMA</p>
            <p>{h.text}.</p>
            <DammaSeal href={`/report/${EXAMPLE_REPORT_ID}`} />
          </div>
        </div>
      </div>
      </div>
      </div>
    </section>
  );
}
