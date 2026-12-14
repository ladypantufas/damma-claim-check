// The thematic blocks of a DAMMA analysis (Bianca, 14/12/2026). Display only:
// the three active blocks always run together; "build your own analysis" is a future idea
// and is shown disabled and marked "Coming soon", so it never looks like it works.

const ACTIVE = [
  { name: "Journalistic", body: "Facts, sources and quotes in the text." },
  { name: "FinaNews", body: "Market numbers against CoinGecko, B3 and SEC data." },
  { name: "Compliance", body: "Rules and disclosures the text should follow." },
];

const FUTURE = ["Health", "Environmental", "Legal", "Politics"];

export default function BlockPicker() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">Blocks in this analysis</p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {ACTIVE.map((b) => (
          <li key={b.name} className="flex flex-col gap-1 rounded-2xl border border-accent bg-accent-soft p-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-accent">
              <span aria-hidden className="grid h-4 w-4 place-items-center rounded-full bg-accent text-[10px] text-white">✓</span>
              {b.name}
            </span>
            <span className="text-xs text-ink-soft">{b.body}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-line p-3">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Build your own analysis</span>
          <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-soft">Coming soon</span>
        </p>
        <p className="text-xs text-ink-soft">Later you will pick the blocks for each check. Not available in this demo.</p>
        <div className="flex flex-wrap gap-2" aria-disabled>
          {FUTURE.map((f) => (
            <span key={f} className="cursor-not-allowed rounded-full border border-line px-3 py-1 text-xs text-ink-soft/70">+ {f}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
