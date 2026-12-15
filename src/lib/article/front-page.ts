// Front pages and section pages (15/12/2026, Bianca pasted https://investnews.com.br/): a home page
// lists many news items, so there is no single content to check and the report came back empty.
// DAMMA asks for the link of one content instead of guessing which item the person meant.

/** The link is a site's home page: no path ("/") and no article id in the query (WordPress "?p=123"). */
export function isFrontPageUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  const path = u.pathname.replace(/\/+$/, "");
  const articleQuery = [...u.searchParams.keys()].some((k) => /^(p|id|page_id|article|noticia|story)$/i.test(k));
  return path === "" && !articleQuery;
}

/**
 * The page read declares itself as a website and not an article: no NewsArticle-like structured
 * data, og:type "website" and no publication date. Typical of home and section pages.
 */
export const looksLikeFrontPage = (p: { has_article_data: boolean; og_type: string | null; published_at: string | null }) =>
  !p.has_article_data && (p.og_type ?? "").toLowerCase() === "website" && !p.published_at;

export const FRONT_PAGE_MESSAGE = {
  en: "This link is a front page with many news items, not one content. Open the news you want to check and paste the link of that page.",
  pt: "Esse link é a página inicial (ou de seção) do site, com várias notícias, e não um conteúdo só. Abra a notícia que você quer checar e cole o link dela.",
};
