"use client";

// Runs `reset` when the person comes back to this page with the browser's Back button.
//
// Why: with cacheComponents (next.config.ts), Next keeps the previous page alive and hidden
// (React Activity), so its state survives. A page that set "busy" before opening the report
// came back with the button still disabled (Bianca, 15/12/2026). React re-runs effects when a
// hidden page is shown again, so this effect runs on every return. The pageshow listener
// covers the browser's own back/forward cache after a full page load.

import { useEffect, useRef } from "react";

export function useResetOnReturn(reset: () => void) {
  const ref = useRef(reset);
  useEffect(() => {
    ref.current = reset;
  });
  useEffect(() => {
    queueMicrotask(() => ref.current());
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) ref.current();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}
