# Casos-ouro: como saber se uma mudança quebrou algo

Guia rápido em português para quem vai rodar o DAMMA Claim Check (13/12/2026).

## O que é

Casos-ouro são textos reais com um gabarito: uma lista do que o laudo **deve** ter e do que **não deve** ter. Exemplos:
- o laudo do Money Times não pode marcar a linha "Por Kaype Abreu" como fora de contexto;
- "o segundo dia consecutivo" não pode aparecer como fonte.

Depois de cada mudança no código, rodamos os casos-ouro. Se algo que funcionava parar de funcionar, o runner avisa com `FAIL`.

- Gabarito: `tests/golden/casos-ouro-v0.json`.
- Runner: `scripts/golden.ts`.
- Textos reais: **ficam fora do GitHub** por direitos autorais. Peça a pasta para a Bianca.

## Como rodar

Pré-requisitos: `npm ci` feito e as chaves no ambiente (`GROQ_API_KEY`, `COINGECKO_API_KEY`, `BRAPI_API_KEY`).

```bash
# 1) Replay: usa as respostas da IA já guardadas no cache. Não gasta token.
#    Rode depois de cada mudança.
EXTRACTION_CACHE_DIR=<pasta do cache> npx tsx scripts/golden.ts <pasta com os textos>

# 2) Live: chama a IA de verdade e atualiza o cache.
#    Rode uma vez por dia e antes da demo.
EXTRACTION_CACHE_DIR=<pasta do cache> npx tsx scripts/golden.ts <pasta com os textos> --live --out resultado.json

# Só um caso:
npx tsx scripts/golden.ts <pasta com os textos> --case CO-01
```

No container da Claude, coloque `NODE_USE_ENV_PROXY=1` na frente do comando.

Atenção: o modo live só chama a IA para textos que ainda não estão no cache. Para medir a IA de novo nos mesmos textos, use uma pasta de cache nova (vazia).

## Como ler o resultado

| Marca | Significado |
|---|---|
| `ok` | Passou |
| `open` | Falha conhecida, ainda não corrigida (está no registro de falhas) |
| `FIXED` | Era falha conhecida e agora passa: tire o `"open": true` do gabarito |
| `FAIL` | Regressão: algo que funcionava quebrou. O comando termina com erro |

A última linha resume tudo, por exemplo: `23/26 passed; 3 known open; 0 FAIL`.

## Quando muda uma regra

O cache guarda o resultado **depois** das nossas regras. Se você mudar uma regra de validação ou de pós-processamento, troque o valor de `RULES_VERSION` em `src/lib/claims/cache.ts`. Senão, os textos que já estão no cache continuam com a regra antiga. Depois rode uma vez no modo live.

## Como adicionar um caso

1. Salve o texto na pasta de textos, fora do repositório.
2. No gabarito, crie um caso com `id`, `text_file`, `published_at`, `article_url` e `author_handle`.
3. Em `expect`, escreva o que deve ou não deve aparecer. O caminho aponta para o campo do laudo; a sintaxe está em `src/lib/golden/expect.ts`.
4. Se for uma falha ainda não corrigida, marque `"open": true`.

## Histórico (13/12/2026, rodando com a IA de verdade)

| Momento | Passam | Regressões |
|---|---|---|
| Antes das correções | 12 de 26 | n/a |
| Depois da P1 (separar a matéria do resto da página, PR #5) | 19 de 26 | 0 |
| Depois da P2 (palavras ambíguas, fonte interessada, PR #6) | 23 de 26 | 0 |
| Depois da P3 (lei vencida e texto antigo, PR #7) | 27 de 28 (2 verificações novas) | 0 |
| Depois da P4 (números sem checar e tabela sem TAB, PR #8) | 32 de 32 (4 verificações novas) | 0 |
