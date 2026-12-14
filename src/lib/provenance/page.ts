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
// Many news sites refuse requests that do not look like a browser (F23 follow-up, 13/12/2026).
const HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  "accept-language": "pt-BR,pt;q=0.9,en;q=0.8",
};
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; page: PageResult }>();

/** Decode with the charset the page declares (some Brazilian sites still use ISO-8859-1). */
export function decodeHtml(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const declared =
    /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(declared.toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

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

/** Wait before the single retry: the site's Retry-After in seconds, capped at 3 s; 1.5 s if absent. */
export function retryWaitMs(retryAfter: string | null): number {
  const secs = Number(retryAfter);
  return Number.isFinite(secs) && secs > 0 ? Math.min(secs, 3) * 1000 : 1500;
}

export async function fetchPublicPage(url: string | null): Promise<PageResult> {
  const fail = (detail: string): PageResult => ({ ok: false, html: "", final_url: null, detail });
  if (!url) return fail("No link was given.");
  if (!isSafePublicUrl(url)) return fail("The link is not a public https page.");
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.page;
  try {
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: HEADERS });
      // Busy sites answer 429 or 503 (14/12/2026, solana.com): wait what they ask, at most 3 s, and try once more.
      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, retryWaitMs(res!.headers.get("retry-after"))));
        res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: HEADERS });
      }
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!next) break;
      current = new URL(next, current).toString();
      if (!isSafePublicUrl(current)) return fail("The link redirects to a page that is not public https.");
    }
    if (!res || !res.ok) {
      const why =
        res?.status === 401 || res?.status === 403
          ? " The site refuses automated reading; paste the text instead."
          : res?.status === 429 || res?.status === 503
            ? " The site is busy and asked us to wait; try again in a few minutes or paste the text."
            : "";
      return fail(`The page could not be read (HTTP ${res?.status ?? "none"}).${why}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer()).subarray(0, MAX_BYTES);
    const page = { ok: true, html: decodeHtml(bytes, res.headers.get("content-type")), final_url: current, detail: "" };
    if (cache.size > 50) cache.clear();
    cache.set(url, { at: Date.now(), page });
    return page;
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    const code = err.cause?.code ? `, ${err.cause.code}` : "";
    return fail(`The page could not be read (${err.name}${code}).`);
  }
}
