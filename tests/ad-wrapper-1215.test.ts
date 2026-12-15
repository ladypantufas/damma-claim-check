// InvestNews 15/12/2026 (laudo 4910063b): os dois primeiros parágrafos vinham dentro de
// <div class="floating-ad-container"> e o leitor descartava, então o laudo começava no meio.
// Estrutura copiada da página real (texto encurtado).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArticle } from "../src/lib/article/parse";

const P = (t: string) => `<p class="wp-block-paragraph">${t}</p>`;
const filler = "A Pampa, presidida pelo empresário argentino Marcelo Mindlin, criou recentemente uma unidade chamada Pampa AI para desenvolver data centers.";
const html = `<html><head><meta property="og:type" content="article"></head><body>
<div class="singular-post default-post-template"><h1>EXIM e data center em Vaca Muerta</h1><div class="post-content">
<div class="floating-ad-container"><div id="ad-category" class="ins-ad ins-ad--floating" data-ins-ad-label="#ad-category · 300x250"></div>
${P("O Export-Import Bank (EXIM), agência oficial de crédito à exportação dos EUA, sinalizou disposição de fornecer até US$ 3,5 bilhões em financiamento para um data center na região de Vaca Muerta, na Argentina.")}
${P("O foco é a abundância de gás natural em Vaca Muerta para atender clientes de IA na América Latina, segundo comunicado da Pampa Energía.")}
</div>
${P("A Firebird desenvolveria e operaria o campus, inicialmente instalado numa unidade de geração de energia da Pampa. A estrutura usaria chips da Nvidia.")}
<h3>Leia também</h3>
${P(filler)}${P(filler.replace("Pampa AI", "Pampa IA"))}${P("O data center poderia começar a operar em 2027 com capacidade inicial de 35 megawatts, podendo chegar a 780 megawatts.")}
</div></div>
<div class="ad-slot"><p>Anúncio curto</p></div>
</body></html>`;

test("parágrafos dentro de contêiner de anúncio entram no texto; espaço de anúncio e 'Leia também' não", () => {
  const a = parseArticle(html, "https://investnews.com.br/negocios/data-center-de-ia-em-vaca-muerta-argentina/");
  assert.match(a.text, /^O Export-Import Bank \(EXIM\)/);
  assert.match(a.text, /O foco é a abundância de gás natural/);
  assert.ok(a.text.indexOf("Export-Import") < a.text.indexOf("Firebird"));
  assert.doesNotMatch(a.text, /Leia também/);
  assert.doesNotMatch(a.text, /Anúncio curto/);
});
