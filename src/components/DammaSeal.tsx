"use client";

// DAMMA seal (14/12/2026, Bianca): marks content DAMMA already checked. A click takes the person
// to DAMMA, where their checks and reports are. Original design in DAMMA colours.

import Link from "next/link";
import { useLang } from "@/lib/i18n";

export default function DammaSeal({ href = "/reports", className = "", lang }: { href?: string; className?: string; lang?: "en" | "pt" }) {
  const ui = useLang();
  const t = lang ? (en: string, pt: string) => (lang === "pt" ? pt : en) : ui.t; // a report keeps its own language
  return (
    <Link
      href={href}
      title={t("Checked by DAMMA: open your checks and reports", "Checado pela DAMMA: abra suas checagens e laudos")}
      className={`inline-flex w-fit items-center gap-1.5 rounded-full border border-accent bg-card py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold text-accent hover:bg-accent-soft ${className}`}
    >
      <span className="grid h-5 w-5 place-items-center rounded-full bg-accent-soft">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" className="h-3.5 w-3.5" />
      </span>
      {t("Checked by DAMMA", "Checado pela DAMMA")}
    </Link>
  );
}
