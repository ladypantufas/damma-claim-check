// Link da capa do InvestNews (Bianca, 15/12/2026): pedir o link de um conteúdo, não checar a capa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isFrontPageUrl, looksLikeFrontPage } from "../src/lib/article/front-page";
import { parseArticle } from "../src/lib/article/parse";

test("link de capa: só domínio, sem caminho e sem id de matéria", () => {
  assert.equal(isFrontPageUrl("https://investnews.com.br/"), true);
  assert.equal(isFrontPageUrl("https://investnews.com.br"), true);
  assert.equal(isFrontPageUrl("https://www.infomoney.com.br/?utm_source=x"), true);
  assert.equal(isFrontPageUrl("https://site.com.br/?p=12345"), false);
  assert.equal(isFrontPageUrl("https://investnews.com.br/financas/ibovespa-hoje/"), false);
  assert.equal(isFrontPageUrl("não é link"), false);
});

test("página lida: site sem dado de matéria, og:type website e sem data = capa ou seção", () => {
  assert.equal(looksLikeFrontPage({ has_article_data: false, og_type: "website", published_at: null }), true);
  assert.equal(looksLikeFrontPage({ has_article_data: true, og_type: "website", published_at: null }), false);
  assert.equal(looksLikeFrontPage({ has_article_data: false, og_type: "article", published_at: null }), false);
  assert.equal(looksLikeFrontPage({ has_article_data: false, og_type: "website", published_at: "2026-12-15T10:00:00Z" }), false);
  const para = "<p>" + "Texto da seção com várias chamadas de notícias diferentes. ".repeat(20) + "</p>";
  const section = `<html><head><meta property="og:type" content="website"></head><body><main>${para}</main></body></html>`;
  assert.equal(parseArticle(section, "https://site.com.br/mercados/").front_page, true);
  const article = `<html><head><meta property="og:type" content="article"><meta property="article:published_time" content="2026-12-15T10:00:00Z"></head><body><article>${para}</article></body></html>`;
  assert.equal(parseArticle(article, "https://site.com.br/mercados/noticia-x/").front_page, false);
});
