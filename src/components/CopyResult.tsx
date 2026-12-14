"use client";

// Copy the result of a report (14/12/2026, Bianca): a short text with the result and the link,
// for the person to paste where the content came from (a reply, a comment, a message).

import { useState } from "react";

export default function CopyResult({ text, path, labels }: { text: string; path: string; labels: { copy: string; done: string; hint: string } }) {
  const [done, setDone] = useState(false);
  async function copy() {
    const full = `${text}\n${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      window.prompt(labels.copy, full); // clipboard blocked: show the text to copy by hand
    }
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={copy} className="rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-white">
        {done ? labels.done : labels.copy}
      </button>
      <span className="text-xs text-ink-soft">{labels.hint}</span>
    </div>
  );
}
