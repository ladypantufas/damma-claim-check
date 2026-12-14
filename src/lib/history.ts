// Report history kept in this browser only (no login in the demo, 14/12/2026).
// Each report the person opens is remembered here so they can find it again on /reports.

export interface HistoryEntry {
  id: string;
  kind: "article" | "post";
  title: string;
  checked_at: string;
  opened_at: string;
}

const KEY = "damma.reports.v1";
const MAX = 50;

export function listReports(): HistoryEntry[] {
  return parseHistory(localStorage.getItem(KEY) ?? "[]");
}

export function rememberReport(entry: Omit<HistoryEntry, "opened_at">) {
  const rest = listReports().filter((e) => e.id !== entry.id);
  const next = [{ ...entry, opened_at: new Date().toISOString() }, ...rest].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: history is a convenience, never block the report
  }
}

export function forgetAll() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

const EVENT = "damma-history";

/** For useSyncExternalStore: the raw stored list, and a subscription to its changes. */
export function historySnapshot() {
  return localStorage.getItem(KEY) ?? "[]";
}

export function subscribeHistory(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

export function parseHistory(raw: string): HistoryEntry[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function reportHref(e: Pick<HistoryEntry, "id" | "kind">) {
  return e.kind === "post" ? `/post?id=${encodeURIComponent(e.id)}` : `/report/${encodeURIComponent(e.id)}`;
}

/** Short label for a report: the article's site and path, or the first words of the text. */
export function reportTitle(articleUrl: string | null | undefined, text: string) {
  if (articleUrl) {
    try {
      const u = new URL(articleUrl);
      return (u.hostname.replace(/^www\./, "") + u.pathname).slice(0, 80);
    } catch {
      // fall through to the text
    }
  }
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 80 ? `${t.slice(0, 77)}...` : t || "Untitled text";
}
