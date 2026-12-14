// Short reply DAMMA posts under a comment that called @damma: plain lines built only
// from the stored post report (no model, nothing added). The full report is one click away.

import type { PostReport } from "../post/check";

const count = (xs: { verdict: string }[], v: string[]) => xs.filter((x) => v.includes(x.verdict)).length;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const price = (n: number) => `$${n.toLocaleString("en", { maximumFractionDigits: n < 1 ? 8 : 2 })}`;

export function postSummary(r: Pick<PostReport, "stock_claims" | "market_claims" | "tokens" | "targets" | "promotional" | "risk_signals" | "links"> & Partial<Pick<PostReport, "br_bonds">>): string[] {
  const lines: string[] = [];
  const checked = [...r.stock_claims, ...(r.br_bonds ?? []), ...r.market_claims] as { verdict: string }[];
  if (checked.length) {
    const ok = count(checked, ["consistent", "confirmed"]);
    const off = count(checked, ["inaccurate", "overstated", "differs_from_coingecko", "imprecise", "misleading"]);
    lines.push(`${plural(checked.length, "number")} checked against public data: ${ok} match, ${off} do not, ${checked.length - ok - off} could not be decided.`);
  }
  for (const t of r.tokens) {
    if (t.status === "identified" && t.token) {
      const p = t.price_now_usd != null ? `, price now ${price(t.price_now_usd)} (CoinGecko)` : "";
      lines.push(`$${t.ticker} identified as ${t.token.name}${p}.`);
    } else lines.push(`$${t.ticker}: could not tell which token this is, so nothing about it was rated.`);
  }
  if (r.targets.length) lines.push(`${plural(r.targets.length, "price prediction")} recorded with today's price, not rated.`);
  if (r.promotional.length) lines.push(`Promotional language: "${r.promotional[0].words.join('", "')}".`);
  for (const s of r.risk_signals) lines.push(`Risk signal for $${s.ticker}: ${s.detail}`);
  const off = r.links.filter((l) => l.official_match === false).length;
  if (off) lines.push(`${plural(off, "link")} not on the official list of the token.`);
  if (!lines.length) lines.push("No checkable number, token or promotional language in this content. Opinions are not rated.");
  return lines;
}

/** Plain words for a linked page that could not be read; the raw HTTP detail stays out of the reply. */
export function linkFailNote(detail: string, t: (en: string, pt: string) => string): string {
  const head = t("We could not read the linked page", "Não conseguimos ler a página do link");
  if (/HTTP (429|503)/.test(detail))
    return `${head}: ${t("the site is busy right now. Try again in a few minutes. The content's own text was checked above.", "o site está ocupado agora. Tente de novo em alguns minutos. O texto do conteúdo foi checado acima.")}`;
  if (/HTTP (401|403)/.test(detail))
    return `${head}: ${t("the site does not allow automated reading. The content's own text was checked above.", "o site não permite leitura automática. O texto do conteúdo foi checado acima.")}`;
  if (/HTTP 404/.test(detail)) return `${head}: ${t("the page was not found.", "a página não foi encontrada.")}`;
  return `${head}. ${t("The content's own text was checked above.", "O texto do conteúdo foi checado acima.")}`;
}
