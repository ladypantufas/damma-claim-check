// Laudo 4910063b (InvestNews, 15/12/2026): frases de investimento caíam em "fora dos blocos".
// Frases reais do laudo; o resto do laudo é mínimo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { investmentItems, outsideItems, type Report } from "../src/lib/report/view";

const SWAP = "Os EUA concederam à Argentina, em 2025, um swap cambial de US$ 20 bilhões, enquanto a economia, com o caixa apertado, atravessava um turbulento ciclo de eleições de meio de mandato.";
const EXIM = "Em setembro, o EXIM anunciou até US$ 7 bilhões em potenciais financiamentos para projetos argentinos, incluindo até US$ 6 bilhões para um grande empreendimento de gás natural liquefeito (GNL).";
const MW = "O data center seria ligado à usina termelétrica Loma La Lata, da Pampa, e poderia começar a operar em 2027 com capacidade inicial de 35 megawatts, podendo chegar a 780 megawatts até o fim do ano.";
const FIRE = "A Firebird desenvolveria e operaria o campus, inicialmente instalado numa unidade de geração de energia da Pampa.";

const r = {
  steps: {
    step4_blocks: { coverage: { outside_blocks: { items: [SWAP, MW, EXIM, FIRE].map((quote) => ({ quote, topics: ["other"] })) } } },
    step4_journalistic_block: { facts: [] },
    step4_news_block: { not_checkable: [] },
  },
} as unknown as Report;

test("swap e EXIM vão para o Finews como investimento; megawatts e Firebird seguem na página 2", () => {
  assert.deepEqual(investmentItems(r), [SWAP, EXIM]);
  const p2 = outsideItems(r);
  assert.deepEqual(p2.outsideBlocks.map((i) => i.quote), [MW, FIRE]);
  assert.equal(p2.count, 2);
});
