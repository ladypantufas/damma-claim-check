// SYNTHETIC page (invented outlet, people and numbers) for the link input (13/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArticle } from "../src/lib/article/parse";
import { socialNetworkOf } from "../src/lib/article/social";
import { decodeHtml } from "../src/lib/provenance/page";
import { runProvenance } from "../src/lib/provenance";

const BODY = [
  "O token XYZ subiu 12,5% nas últimas 24 horas, para US$ 1,20, segundo dados da plataforma.",
  "A alta veio depois de um anúncio de parceria com uma corretora regional, que vai listar o ativo na próxima semana.",
  "Para a analista Maria Exemplo, da Consultoria Fictícia, o movimento ainda é especulativo e pode se reverter rapidamente.",
  "O volume negociado em 24 horas chegou a US$ 40 milhões, o maior do mês, de acordo com o relatório da própria exchange.",
];

const PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>XYZ dispara 12,5% | Portal Exemplo</title>
<meta property="og:site_name" content="Portal Exemplo">
<meta property="og:image" content="/img/capa.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Portal Exemplo"},
{"@type":"NewsArticle","headline":"XYZ dispara 12,5% após parceria","datePublished":"2026-12-01T14:30:00-03:00",
"author":[{"@type":"Person","name":"Joana Repórter"}],"publisher":{"@type":"Organization","name":"Portal Exemplo"}}]}</script>
</head><body>
<header><nav><a href="/">Home</a><a href="/mercados">Mercados</a></nav></header>
<aside class="ads">PUBLICIDADE</aside>
<main><article>
<h1>XYZ dispara 12,5% após parceria</h1>
<p class="byline">Por Joana Repórter</p>
${BODY.map((p, i) => `<p>${i === 0 ? p.replace("dados da plataforma", '<a href="https://www.coingecko.com/en/coins/xyz">dados da plataforma</a>') : p}</p>`).join("\n")}
<figure><img src="https://cdn.exemplo.com/grafico.png" alt="Gráfico do XYZ"><figcaption>Preço do XYZ em dezembro</figcaption></figure>
<p>Leia também: <a href="https://portal.exemplo.com/outra">Outra matéria</a></p>
</article></main>
<footer>© Portal Exemplo</footer></body></html>`;

test("parseArticle: body, JSON-LD metadata, links and images", () => {
  const a = parseArticle(PAGE, "https://portal.exemplo.com/xyz");
  assert.equal(a.title, "XYZ dispara 12,5% após parceria");
  assert.deepEqual(a.authors, ["Joana Repórter"]);
  assert.equal(a.metadata_source.authors, "structured_data");
  assert.equal(a.published_at, "2026-12-01T17:30:00.000Z");
  assert.equal(a.site_name, "Portal Exemplo");
  for (const p of BODY) assert.ok(a.text.includes(p), `missing paragraph: ${p.slice(0, 40)}`);
  assert.ok(!a.text.includes("PUBLICIDADE"));
  assert.ok(!a.text.includes("Home"));
  assert.ok(a.links.some((l) => l.href === "https://www.coingecko.com/en/coins/xyz" && l.text === "dados da plataforma"));
  assert.equal(a.images[0].src, "https://portal.exemplo.com/img/capa.jpg");
  assert.ok(a.images.some((i) => i.caption === "Preço do XYZ em dezembro"));
  assert.deepEqual(a.warnings, []);
});

test("parseArticle: no body found gives a clear warning, not a crash", () => {
  const a = parseArticle("<html><head><title>x</title></head><body><div id=app></div></body></html>", "https://a.com/x");
  assert.equal(a.text, "");
  assert.match(a.warnings[0], /paste the text/);
});

test("parseArticle: meta tag fallback for author and date", () => {
  const html = `<html><head><meta name="author" content="Pedro Autor"><meta property="article:published_time" content="2026-11-30T10:00:00Z"></head>
  <body><article>${BODY.map((p) => `<p>${p}</p>`).join("")}</article></body></html>`;
  const a = parseArticle(html, "https://b.com/y");
  assert.deepEqual(a.authors, ["Pedro Autor"]);
  assert.equal(a.metadata_source.authors, "meta_tag");
  assert.equal(a.published_at, "2026-11-30T10:00:00.000Z");
});

test("decodeHtml: ISO-8859-1 pages keep accents", () => {
  const bytes = new Uint8Array([...Buffer.from('<meta charset="iso-8859-1"><p>', "latin1"), 0x61, 0xe7, 0xe3, 0x6f, ...Buffer.from("</p>", "latin1")]);
  assert.ok(decodeHtml(bytes, "text/html").includes("ação"));
  assert.ok(decodeHtml(Buffer.from("<p>ação</p>"), "text/html; charset=utf-8").includes("ação"));
});

test("runProvenance: text from the link matches the page, body links become sources, page metadata kept", async () => {
  const a = parseArticle(PAGE, "https://portal.exemplo.com/xyz");
  const r = await runProvenance(
    { text: a.text, author_handle: null, article_url: "https://portal.exemplo.com/xyz", text_source: "link" },
    {
      fetchPage: async () => ({ ok: true, html: PAGE, final_url: "https://portal.exemplo.com/xyz", detail: "" }),
      outOfContext: async () => ({ status: "checked", detail: "", flags: [] }) as never,
      statements: async () => ({ statements: [], opinions: [], facts: [] }) as never,
    },
  );
  assert.equal(r.integrity.alteration.status, "matches_source", JSON.stringify(r.integrity.alteration));
  assert.match(r.integrity.alteration.detail, /read from this page by DAMMA/);
  const cg = r.authorship.sources.find((s) => s.ref === "https://www.coingecko.com/en/coins/xyz");
  assert.ok(cg, "body link should be a cited source");
  assert.equal(cg.type, "primary");
  assert.match(cg.criterion, /Linked in the article body/);
  assert.ok(!r.authorship.sources.some((s) => s.ref.includes("portal.exemplo.com")), "links to the outlet itself are left out");
  assert.equal(r.page_metadata?.authors[0], "Joana Repórter");
  assert.equal(r.page_metadata?.external_links, 1);
  assert.equal(r.text_source, "link");
});

test("parseArticle: live price chips inside a sentence are removed (CoinDesk-like markup)", () => {
  const chip = `<span data-submodule-name="price-chip" class="px-1"><a href="/price/abc"><span>ABC</span><span>$9.876,54</span></a></span>`;
  const html = `<html><body><article>
  <p>O token ABC ${chip} recuperou mais de US$ 200 desde a mínima de sexta-feira e tenta encerrar uma sequência de quedas semanais.</p>
  ${BODY.map((p) => `<p>${p}</p>`).join("")}</article></body></html>`;
  const a = parseArticle(html, "https://c.com/z");
  assert.ok(a.text.includes("O token ABC recuperou mais de US$ 200"), a.text.slice(0, 200));
  assert.ok(!a.text.includes("9.876,54"));
});

test("parseArticle: tables come out one row per line, cells separated by TAB", () => {
  const html = `<html><body><article>${BODY.map((p) => `<p>${p}</p>`).join("")}
  <figure><table><tr><th>Código</th><th>Empresa</th><th>Variação na semana</th></tr>
  <tr><td>AAAA3</td><td>Empresa A</td><td>3,99%</td></tr><tr><td>BBBB4</td><td>Empresa B</td><td>-1,20%</td></tr></table></figure>
  <p>Fonte: Plataforma Fictícia</p></article></body></html>`;
  const a = parseArticle(html, "https://d.com/t");
  assert.ok(a.text.includes("Código\tEmpresa\tVariação na semana\n\nAAAA3\tEmpresa A\t3,99%\n\nBBBB4\tEmpresa B\t-1,20%"), JSON.stringify(a.text.slice(-200)));
});

// Instagram post links cannot be read (sign-in wall): the person is told to paste the text (14/12/2026).
test("social network links are recognised before fetching", () => {
  assert.equal(socialNetworkOf("https://www.instagram.com/p/Dg0mTiIDvsV/?img_index=1"), "Instagram");
  assert.equal(socialNetworkOf("https://x.com/someone/status/1"), "X");
  assert.equal(socialNetworkOf("https://m.facebook.com/post"), "Facebook");
  assert.equal(socialNetworkOf("https://www.coindesk.com/markets/x"), null);
  assert.equal(socialNetworkOf("https://notinstagram.com/p/1"), null);
  assert.equal(socialNetworkOf("not a url"), null);
});
