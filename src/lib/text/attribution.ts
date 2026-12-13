// Shared vocabulary for attribution words (PT and EN), so every step reads them the same way.
// "segundo" is both "according to" (segundo o Dieese) and the ordinal "second"
// (o segundo dia consecutivo). Failure F04 of the failure log (CoinDesk, 13/12/2026): the
// journalistic block read the ordinal as a source. Ordinal when an article or determiner comes
// right before it, or when a counting noun comes right after it.

const ATTRIBUTION = /(?<![\p{L}])(afirmou|disse|declarou|informou|segundo|de acordo com|conforme|according to|said|stated|reported)(?![\p{L}])[^,.;]{0,60}/giu;
const BEFORE_ORDINAL = /(?:^|[^\p{L}])(?:o|a|os|as|um|uma|pelo|pela|do|da|no|na|ao|à|seu|sua|nosso|nossa|este|esta|esse|essa|neste|nesta|nesse|nessa|deste|desta|cada|pelos|pelas)\s+$/iu;
const AFTER_ORDINAL =
  /^\s+(?:dia|dias|vez|vezes|lugar|ano|anos|m[eê]s|semana|semestre|trimestre|turno|mandato|tempo|colocad[oa]|maior|menor|melhor|pior|consecutiv[oa]s?|seguid[oa]s?|etapa|fase|rodada|round|bimestre|quadrimestre|grau|n[ií]vel|andar|plano|time|jogo|tempo)(?![\p{L}])/iu;

/** True when "segundo" at `index` of `text` is the ordinal ("o segundo dia"), not "according to". */
export function isOrdinalSegundo(text: string, index: number, length = "segundo".length): boolean {
  return BEFORE_ORDINAL.test(text.slice(Math.max(0, index - 12), index)) || AFTER_ORDINAL.test(text.slice(index + length));
}

/** The first attribution phrase in a sentence ("segundo o Dieese"), or null. Skips the ordinal "segundo". */
export function findAttribution(sentence: string): string | null {
  for (const m of sentence.matchAll(ATTRIBUTION)) {
    const word = m[1].toLowerCase();
    if (word === "segundo" && isOrdinalSegundo(sentence, m.index ?? 0)) continue;
    return m[0].trim();
  }
  return null;
}
