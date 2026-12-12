// Prompt for claim extraction (guide section 5.2).

export function buildExtractionPrompt(text: string): string {
  return `You extract verifiable numeric market claims about crypto tokens from a text.
The text can be in English or Portuguese. Answer only with JSON in the given schema.

Rules:
1. One entry per numeric claim about a token's price, price change (%), market cap, 24h volume or pool liquidity.
2. Only claims about past or present facts. Ignore predictions, targets, opinions and hypotheticals
   (for example "will go 10x", "vai subir 10x", "could reach $1", "price target").
3. Never fill a field with information that is not in the text. If a field is not in the text, use null.
4. "quote" must be copied exactly from the text, character by character, and contain the claim.
5. "token_mention": the token name, ticker or address exactly as written in the text.
6. "contract_address": only if a Solana address is written in the text, otherwise null.
7. "metric": price | price_change_pct | market_cap | volume_24h | pool_liquidity.
   "unit": "percent" for price_change_pct, "USD" for everything else.
8. "claimed_value": a plain number. Expand abbreviations: "$1.2B" = 1200000000, "US$ 3 mi" = 3000000,
   "2,5 bilhões" = 2500000000, "50k" = 50000. Portuguese uses comma as decimal separator ("0,45" = 0.45).
   A fall ("caiu 20%", "dropped 20%") is a negative price_change_pct (-20).
9. Only claims in US dollars. Skip values in other currencies (for example R$ or EUR). A percentage change is not a currency value: keep it even when the same sentence has a price in another currency.
10. "qualifier": how the text states the number.
    "at_least" for "over", "more than", "above", "tops", "clears $1", "mais de", "acima de".
    "at_most" for "under", "less than", "below", "up to", "menos de", "abaixo de".
    "approximate" for "about", "around", "nearly", "almost", "cerca de", "quase".
    "exact" when the number has no such word.
11. "period": the time window as written or implied by the claim ("24h", "7d", "1h"), otherwise null.
12. "claim_time": ISO 8601 only if the text states the exact date and time of the claim, otherwise null.
13. Number the ids "c1", "c2", ...
14. If there are no numeric market claims, use "claims": [].
15. "not_checkable": statements about tokens or markets that are not numeric market claims, copied exactly in "quote".
    "reason": "opinion_or_prediction" for opinions, predictions, targets and judgments ("will go 10x",
    "best project this cycle", "vai explodir"); "non_numeric_fact" for facts without a market number
    ("listed on Binance", "partnership with Visa announced", "o time lançou a v2"). Empty list if none.
16. "context_flags": sentences to flag, copied exactly in "quote". Empty list if none.
    "reason": "unsupported_conclusion" when the text states a conclusion or a cause as a fact and the text
    itself gives no data that supports it ("this proves JUP is dead", "the drop was caused by the hack",
    "isso confirma que o projeto acabou"). "possibly_out_of_context" when a sentence does not relate to
    the rest of the text, as if it came from another context. Flag only clear cases.

Text:
"""
${text}
"""`;
}
