"use client";

// Landing hero (14/12/2026): the section stays pinned for about two screens of scroll while the
// film plays. Three moments, driven by the scroll:
//   1. "Truth / has provenance." in two halves that move apart and fade.
//   2. Three pairs of words: every number checked, every source named, every report registered.
//   3. The blocks converge into one line (the hash), "Powered by Solana", and the way in.
// With reduced motion the section is one screen, no pin, the film still.

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LightTunnel } from "@/components/site/LightTunnel";
import { useLang } from "@/lib/i18n";
import { EXAMPLE_REPORT_ID } from "@/lib/demo";

const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
/** 0 before a, 1 after b, linear in between. */
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

const WORDS = [
  ["Every number", "checked.", "Cada número", "checado."],
  ["Every source", "named.", "Cada fonte", "nomeada."],
  ["Every report", "on record.", "Cada laudo", "registrado."],
];

function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

export function HeroStory() {
  const { t, lang } = useLang();
  const reduced = useReducedMotion();
  const story = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const film = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const words = useRef<(HTMLSpanElement | null)[]>([]);
  const wordsBox = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const [ctaOn, setCtaOn] = useState(false);

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = story.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const run = el.offsetHeight - window.innerHeight;
      const p = clamp(-rect.top / Math.max(run, 1));
      progress.current = p;

      // 1. Title halves move apart, blur and fade.
      const a = seg(p, 0.04, 0.3);
      const shift = `calc(${a * 22}vw)`;
      if (left.current) Object.assign(left.current.style, { translate: `calc(-1 * ${shift}) 0`, opacity: `${1 - a}`, filter: `blur(${a * 10}px)` });
      if (right.current) Object.assign(right.current.style, { translate: `${shift} 0`, opacity: `${1 - a}`, filter: `blur(${a * 10}px)` });
      if (hint.current) hint.current.style.opacity = `${1 - seg(p, 0, 0.08)}`;

      // 2. Word pairs come in one after the other, then leave together.
      const out = seg(p, 0.68, 0.74);
      words.current.forEach((w, i) => {
        if (!w) return;
        const k = seg(p, 0.3 + Math.floor(i / 2) * 0.1, 0.38 + Math.floor(i / 2) * 0.1);
        // Words come in sharp and leave by fading only: no blur, so they never read as smudges.
        w.style.opacity = `${k * (1 - out)}`;
        w.style.clipPath = `inset(0 0 ${(1 - k) * 100}% 0)`;
        w.style.translate = `0 ${(1 - k) * 0.4}em`;
      });

      // 3. Caption and buttons.
      const c = seg(p, 0.74, 0.88);
      if (caption.current) Object.assign(caption.current.style, { opacity: `${c}`, translate: `0 ${(1 - c) * 24}px` });
      setCtaOn(c > 0.4);

      // The film frame closes in slightly at the end, so the page below arrives.
      const e = seg(p, 0.9, 1);
      if (film.current) Object.assign(film.current.style, { inset: `${12 + e * 20}px`, borderRadius: `${24 + e * 16}px` });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced]);

  const heading = [t("Truth", "A verdade"), t("has provenance.", "tem procedência.")];

  return (
    <section
      ref={story}
      aria-label={t("DAMMA, truth has provenance", "DAMMA, a verdade tem procedência")}
      className={reduced ? "relative" : "relative h-[calc(100svh+200svh)]"}
    >
      <div className="sticky top-(--nav-h) h-[calc(100svh-var(--nav-h))] overflow-hidden">
        <div ref={film} className="absolute inset-3 overflow-hidden rounded-3xl bg-film">
          {/* Soft focus turns the blocks into veils of light that overlap (15/12). */}
          <LightTunnel progress={progress} still={reduced} className="absolute inset-0 h-full w-full blur-[8px] saturate-[1.15]" />
          {/* Soft vignette so the text reads on top of the light. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(12,8,9,0.75)_100%)]" />
          {/* Dark band across the middle, where the words sit, so the white light never washes them out. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_22%,rgba(12,8,9,0.72)_38%,rgba(12,8,9,0.72)_62%,transparent_78%)]" />
        </div>

        <div className="relative z-10 flex h-full flex-col px-6 text-paper sm:px-10">
          {/* 1. Title */}
          <h1 className={`display on-film pointer-events-none absolute inset-x-6 flex flex-col gap-2 text-[clamp(3rem,8.5vw,8.5rem)] sm:inset-x-10 md:flex-row md:justify-between ${reduced ? "top-[14%]" : "top-1/2 -translate-y-1/2"}`}>
            <span ref={left} className="block will-change-[translate,opacity,filter]">{heading[0]}</span>
            <span ref={right} className="block text-right will-change-[translate,opacity,filter]">{heading[1]}</span>
          </h1>

          {/* 2. Word pairs on each side of the light. */}
          {!reduced && (
            <div ref={wordsBox} aria-hidden className="display on-film pointer-events-none absolute inset-x-6 top-1/2 grid -translate-y-1/2 grid-cols-2 gap-x-[18vw] text-[clamp(1.75rem,4.4vw,4.75rem)] sm:inset-x-10">
              <div className="flex flex-col items-end text-right">
                {WORDS.map((w, i) => (
                  <span key={w[0]} ref={(n) => { words.current[i * 2] = n; }} className="block opacity-0">{lang === "pt" ? w[2] : w[0]}</span>
                ))}
              </div>
              <div className="flex flex-col items-start">
                {WORDS.map((w, i) => (
                  <span key={w[1]} ref={(n) => { words.current[i * 2 + 1] = n; }} className="block text-paper opacity-0">{lang === "pt" ? w[3] : w[1]}</span>
                ))}
              </div>
            </div>
          )}
          <p className="sr-only">{WORDS.map((w) => (lang === "pt" ? `${w[2]} ${w[3]}` : `${w[0]} ${w[1]}`)).join(" ")}</p>

          {/* 3. Caption and the way in. */}
          <div
            ref={caption}
            inert={!(ctaOn || reduced)}
            className={`on-film absolute inset-x-6 bottom-[9%] mx-auto flex max-w-2xl flex-col items-center gap-6 text-center sm:inset-x-10 ${reduced ? "" : "opacity-0"}`}
          >
            <p className="eyebrow text-paper/70">Powered by Solana</p>
            <p className="text-base text-paper/90 sm:text-lg">
              {t(
                "DAMMA reads a news article or a post, checks every market number against public data at the time it was published, and writes the report's fingerprint on Solana. Anyone can verify it.",
                "A DAMMA lê uma notícia ou um post, checa cada número de mercado com dados públicos da hora da publicação e grava a impressão digital do laudo na Solana. Qualquer pessoa confere.",
              )}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/app" className="btn btn-light">
                {t("Verify with DAMMA", "Verifique com a DAMMA")} <span className="arrow" aria-hidden>↗</span>
              </Link>
              <Link href={`/report/${EXAMPLE_REPORT_ID}`} className="btn btn-secondary text-paper">
                {t("See a real report", "Ver um laudo real")} <span className="arrow" aria-hidden>↗</span>
              </Link>
            </div>
          </div>

          {!reduced && (
            <p ref={hint} className="eyebrow absolute inset-x-0 bottom-8 text-center text-paper/60">
              {t("Scroll", "Role")} ↓
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
