"use client";

// How DAMMA checks: the 6 steps and the public routes, moved out of the account home (14/12/2026).

import Link from "next/link";
import { useLang } from "@/lib/i18n";

const STEPS = [
  ["Integrity", "Was the text changed from the page it came from? (AI-generated content is not detected yet.)", "Integridade", "O texto foi alterado em relação à página de origem? (Conteúdo gerado por IA ainda não é detectado.)"],
  ["Sources and authors", "Who said it, and do they have an interest in it?", "Fontes e autores", "Quem disse, e tem interesse no assunto?"],
  ["Thematic module", "The rules of the field. Here: market claims, checked against CoinGecko, SEC filings and daily prices.", "Módulo temático", "As regras da área. Aqui: afirmações de mercado, checadas com CoinGecko, registros da SEC e preços diários."],
  ["Report", "Data, method and result, in plain language.", "Laudo", "Dados, método e resultado, em linguagem simples."],
  ["On-chain record", "The report's SHA-256 is written on Solana, so anyone can verify it was never changed.", "Registro on-chain", "O SHA-256 do laudo é gravado na Solana, e qualquer pessoa pode conferir que ele nunca foi alterado."],
  ["Delivery", "A link anyone can open, inside any wallet or app.", "Entrega", "Um link que qualquer pessoa abre, dentro de qualquer carteira ou app."],
];

export default function HowDammaChecks() {
  const { lang, t } = useLang();
  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <h1 className="text-3xl font-semibold">{t("How DAMMA checks", "Como a DAMMA checa")}</h1>
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("What DAMMA does", "O que a DAMMA faz")}</h2>
          <p className="text-ink-soft">
            {t(
              "DAMMA analyzes content and issues a verifiable report. The flow is the same for every field: a base model for integrity and sources, then a thematic module built on the academic references of that field.",
              "A DAMMA analisa conteúdos e emite um laudo verificável. O fluxo é igual para toda área: um modelo base de integridade e fontes, e depois um módulo temático apoiado no referencial acadêmico da área.",
            )}
          </p>
          <ol className="grid gap-3 sm:grid-cols-2">
            {STEPS.map(([title, body, titlePt, bodyPt], i) => (
              <li key={title} className="rounded-2xl border border-line bg-card p-4 text-sm">
                <p className="font-mono text-xs text-accent">{i + 1}</p>
                <p className="font-semibold">{lang === "pt" ? titlePt : title}</p>
                <p className="text-ink-soft">{lang === "pt" ? bodyPt : body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <h2 className="text-lg font-semibold">{t("For wallets and apps", "Para carteiras e apps")}</h2>
          <p className="text-ink-soft">{t("The demo wallet calls the same public routes any wallet can call:", "A carteira demo chama as mesmas rotas públicas que qualquer carteira pode chamar:")}</p>
          <pre className="overflow-x-auto rounded-lg bg-foreground p-3 font-mono text-xs text-white">{`POST /api/post    { "text": "...", "author_handle": "..." }
POST /api/article { "url": "https://..." }  → /api/extract → /api/report`}</pre>
          <Link href="/wallet" className="w-fit underline">{t("Back to the demo wallet", "Voltar para a carteira demo")}</Link>
        </section>
      </main>
    </div>
  );
}
