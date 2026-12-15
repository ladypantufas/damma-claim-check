"use client";

// Report block that opens on click and stays open (15/12/2026, Bianca): little on screen at
// first; once the reader opens a block it stays open, also after a reload (saved in this browser).

import { useEffect, useRef } from "react";

export default function Fold({ storageKey, summary, children }: { storageKey: string; summary: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    try {
      if (ref.current && localStorage.getItem(storageKey) === "open") ref.current.open = true;
    } catch {
      /* storage blocked: the block just starts closed */
    }
  }, [storageKey]);
  function toggle() {
    const el = ref.current;
    if (!el) return;
    try {
      if (el.open) localStorage.setItem(storageKey, "open");
      else localStorage.removeItem(storageKey);
    } catch {
      /* storage blocked */
    }
  }
  return (
    <details ref={ref} onToggle={toggle} className="group rounded-2xl border border-line bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
        {summary}
        <span className="text-xl text-accent transition-transform group-open:rotate-90" aria-hidden>&rsaquo;</span>
      </summary>
      <div className="flex flex-col gap-4 px-5 pb-5">{children}</div>
    </details>
  );
}
