"use client";

// Interface language, PT or EN (Bianca, 14/12/2026). Kept in this browser; English by default.
// Covers the interface only: texts the engine writes inside a report stay in English for now.

import { useSyncExternalStore } from "react";

export type Lang = "en" | "pt";
const KEY = "damma.lang";
const EVENT = "damma-lang";

function read(): Lang {
  return localStorage.getItem(KEY) === "pt" ? "pt" : "en";
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setLang(lang: Lang) {
  localStorage.setItem(KEY, lang);
  document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
  window.dispatchEvent(new Event(EVENT));
}

/** Current language and a picker: t("English", "Português"). */
export function useLang() {
  const lang = useSyncExternalStore(subscribe, read, () => "en" as Lang);
  return { lang, t: (en: string, pt: string) => (lang === "pt" ? pt : en) };
}

/** Inline text for server components: <T en="..." pt="..." />. */
export function T({ en, pt }: { en: string; pt: string }) {
  return <>{useLang().t(en, pt)}</>;
}

export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang } = useLang();
  return (
    <div role="group" aria-label="Language" className={`inline-flex rounded-full border border-current/30 p-0.5 text-xs ${className}`}>
      {(["pt", "en"] as Lang[]).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-3 py-1 font-medium uppercase ${lang === l ? "bg-accent text-white" : "opacity-70"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
