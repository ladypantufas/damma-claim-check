// Fetch a public article page once, for the integrity (step 1) and byline
// (step 2) checks. Only public https pages; every redirect hop is checked.

export interface PageResult {
  ok: boolean;
  html: string;
  final_url: string | null;
  /** Why the page could not be read, when ok is false. */
  detail: string;
}

const MAX_BYTES = 2_000_000;

export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
  if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return false; // IP literals
  return true;
}

export async function fetchPublicPage(url: string | null): Promise<PageResult> {
  const fail = (detail: string): PageResult => ({ ok: false, html: "", final_url: null, detail });
  if (!url) return fail("No article link was given.");
  if (!isSafePublicUrl(url)) return fail("The link is not a public https page.");
  try {
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(8_000), headers: { "user-agent": "DAMMA-ClaimCheck/0.1" } });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!next) break;
      current = new URL(next, current).toString();
      if (!isSafePublicUrl(current)) return fail("The link redirects to a page that is not public https.");
    }
    if (!res || !res.ok) return fail(`The page could not be read (HTTP ${res?.status ?? "none"}).`);
    return { ok: true, html: (await res.text()).slice(0, MAX_BYTES), final_url: current, detail: "" };
  } catch (e) {
    return fail(`The page could not be read (${(e as Error).name}).`);
  }
}
