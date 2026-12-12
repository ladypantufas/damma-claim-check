// Sources cited in the text (guide 5.4): links found in the text, each
// classified as primary (market data, block explorers, the project's own
// site or account) or secondary (anything else, such as press or aggregators).

export type SourceType = "primary" | "secondary";
export interface CitedSource {
  ref: string;
  type: SourceType;
  criterion: string;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
const PRIMARY_DATA_HOSTS = ["coingecko.com", "geckoterminal.com", "solscan.io", "explorer.solana.com", "solana.fm", "orb.helius.dev"];

const hostOf = (u: string): string | null => {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
};
const sameOrSub = (host: string, base: string) => host === base || host.endsWith(`.${base}`);

export function citedSources(text: string, project: { websites: string[]; twitter: string[] }): CitedSource[] {
  const links = [...new Set((text.match(URL_RE) ?? []).map((u) => u.replace(/[.,;:!?]+$/, "")))];
  const projectHosts = project.websites.map(hostOf).filter((h): h is string => !!h);
  const projectTwitter = project.twitter.map((h) => h.toLowerCase());
  return links.map((ref) => {
    const host = hostOf(ref);
    if (!host) return { ref, type: "secondary", criterion: "Not a valid link." };
    if (PRIMARY_DATA_HOSTS.some((b) => sameOrSub(host, b))) return { ref, type: "primary", criterion: "Market data or block explorer." };
    if (projectHosts.some((b) => sameOrSub(host, b))) return { ref, type: "primary", criterion: "Official project website listed on CoinGecko." };
    if ((host === "x.com" || host === "twitter.com") && projectTwitter.includes(new URL(ref).pathname.split("/")[1]?.toLowerCase() ?? "")) {
      return { ref, type: "primary", criterion: "Official project account listed on CoinGecko." };
    }
    return { ref, type: "secondary", criterion: "Not a market data source, block explorer or website CoinGecko lists for the project." };
  });
}
