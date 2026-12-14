import Link from "next/link";

// DAMMA logo (symbol + wordmark), approved by Bianca on 2026-12-14. Links to the home page.
export function DammaLogo({ className = "h-10" }: { className?: string }) {
  return (
    <Link href="/" aria-label="DAMMA home" className="inline-block w-fit">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/damma-logo.svg" alt="DAMMA" className={`${className} w-auto`} />
    </Link>
  );
}
