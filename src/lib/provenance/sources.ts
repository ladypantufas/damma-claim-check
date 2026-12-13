import { legalValidity, type Validity } from "./legal-status";

// Sources cited in the text (guide 5.4): links found in the text, each
// classified as primary (market data, block explorers, the project's own
// site or account) or secondary (anything else, such as press or aggregators).

export type SourceType = "primary" | "secondary";
export interface CitedSource {
  ref: string;
  type: SourceType;
  criterion: string;
  /** Laws and regulations only: is the rule still in force? (P3, 13/12/2026). */
  validity?: Validity;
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

// Laws and regulations cited in the text count as sources (approved by the team 12/12/2026).
// Primary by nature; the official text is not opened in this version.
const LEGAL_RE =
  /\b(?:Lei Complementar|Lei|Decreto(?:-Lei)?|Medida Provis[óo]ria|Emenda Constitucional|Instru[çc][ãa]o Normativa(?: [A-Z]{2,}(?:\/[A-Z]{2,})?)?|Resolu[çc][ãa]o(?: [A-Z]{2,})?|Portaria(?: [A-Z]{2,})?|Ato Conjunto(?: [A-Z]{2,}(?:\/[A-Z]{2,})?)?|Ato Declarat[óo]rio(?: [A-Z]{2,})?)\s+(?:n[º°o.]\s*)?\d[\d.]*(?:\/\d{2,4})?/g;

export function citedLegalSources(text: string): CitedSource[] {
  const refs = [...new Set((text.match(LEGAL_RE) ?? []).map((r) => r.replace(/\s+/g, " ").trim().replace(/\.+$/, "")))];
  return refs.map((ref) => ({
    ref,
    type: "primary" as const,
    criterion: "Law or regulation cited in the text; its content was not checked against the official text in this version.",
    validity: legalValidity(ref),
  }));
}
