// Investment statements with an amount (15/12/2026, Bianca: "todos inferem em investimentos").

const MONEY = /(?:US\$|R\$|€|\$)\s?\d[\d.,]*/u;
const INVEST_WORD = /(?<![\p{L}])(?:investiment\p{L}*|invest\p{L}*|financiament\p{L}*|financi\p{L}*|swap|aporte\p{L}*|cr[ée]dito|empr[ée]stimo\p{L}*|capta[cç][aã]o|emiss[aã]o|IPO|fundo\p{L}*|d[ií]vida|rodada|valuation|aquisi[cç][aã]o|fus[aã]o|deb[eê]ntures?|loan|funding|financing|investment)(?![\p{L}])/iu;

/** A sentence with a money amount and an investment word ("swap cambial de US$ 20 bilhões"). */
export const isInvestmentQuote = (q: string) => MONEY.test(q) && INVEST_WORD.test(q);
