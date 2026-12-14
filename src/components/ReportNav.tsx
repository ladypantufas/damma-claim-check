"use client";

// Back + "My reports" links on a report page. Also remembers the report in this browser's history.

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { rememberReport, type HistoryEntry } from "@/lib/history";

export default function ReportNav({ entry }: { entry: Omit<HistoryEntry, "opened_at"> }) {
  const router = useRouter();
  // Save once per report; the title can change while the person edits the post text.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => rememberReport(entry), [entry.id]);

  function back() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  return (
    <nav className="flex flex-wrap gap-3 text-sm">
      <button onClick={back} className="rounded-full border border-line bg-card px-4 py-1.5">&larr; Back</button>
      <Link href="/reports" className="rounded-full border border-line bg-card px-4 py-1.5">My reports</Link>
      <Link href="/damma" className="rounded-full bg-accent px-4 py-1.5 font-medium text-white">Check another content</Link>
    </nav>
  );
}
