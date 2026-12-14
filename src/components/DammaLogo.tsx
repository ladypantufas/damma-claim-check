"use client";

import Link from "next/link";
import { useContext } from "react";
import { InAccount } from "@/components/AccountShell";

// DAMMA logo (symbol + wordmark), approved by Bianca on 2026-12-14. Links to the home page.
export function DammaLogo({ className = "h-10", light = false }: { className?: string; light?: boolean }) {
  if (useContext(InAccount)) return null; // the account side bar already shows the logo
  return (
    <Link href="/" aria-label="DAMMA home" className="inline-block w-fit">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={light ? "/damma-logo-light.svg" : "/damma-logo.svg"} alt="DAMMA" className={`${className} w-auto`} />
    </Link>
  );
}
