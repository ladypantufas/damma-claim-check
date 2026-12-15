"use client";

// DAMMA account: where a wallet sends people after an @damma check.
// Shows the check that brought them here, what DAMMA is, and a field to check more links or posts.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { checkLink, checkText } from "@/lib/wallet/run";
import { DammaLogo } from "@/components/DammaLogo";
import BlockPicker from "@/components/BlockPicker";
import { useLang } from "@/lib/i18n";
import { useResetOnReturn } from "@/lib/ui/useResetOnReturn";
import { FRONT_PAGE_MESSAGE, isFrontPageUrl } from "@/lib/article/front-page";


export default function DammaAccount() {
  const [ids, setIds] = useState<{ post: string | null; report: string | null }>({ post: null, report: null });
  const [input, setInput] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { t } = useLang();
  // Back from the report: the page comes back as it was, so free the buttons again.
  useResetOnReturn(() => setBusy(false));

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    queueMicrotask(() => setIds({ post: q.get("post"), report: q.get("report") }));
  }, []);

  // Two ways in (Bianca, 14/12/2026): content only, or content and authors. Both go straight to the report.
  async function run(withAuthors: boolean) {
    const value = input.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      if (/^https?:\/\/\S+$/i.test(value)) {
        if (isFrontPageUrl(value)) {
          setError(t(FRONT_PAGE_MESSAGE.en, FRONT_PAGE_MESSAGE.pt));
          setBusy(false);
          return;
        }
        const r = await checkLink(value, withAuthors ? handle() : null, withAuthors);
        router.push(`/report/${r.report_id}`);
      } else {
        // Text or post: the same report with three blocks as a link (14/12/2026).
        const r = await checkText(value, withAuthors ? handle() : null, withAuthors);
        router.push(`/report/${r.report_id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function handle() {
    const a = author.trim().replace(/^@/, "");
    return a ? `@${a}` : null;
  }

  const hasCheck = ids.post || ids.report;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <DammaLogo />
          <h1 className="text-3xl font-semibold">{hasCheck ? t("Your check is ready.", "Sua checagem está pronta.") : t("Check what you read, before you act on it.", "Cheque o que você lê antes de agir.")}</h1>
        </header>

        {hasCheck && (
          <section className="flex flex-col gap-3 rounded-3xl border border-accent bg-card p-6 shadow-sm">
            <p className="text-sm text-ink-soft">{t("From your @damma reply in the wallet. Each report can be registered on Solana devnet and verified by anyone.", "Da sua resposta @damma na carteira. Cada laudo pode ser registrado na devnet da Solana e conferido por qualquer pessoa.")}</p>
            <div className="flex flex-wrap gap-3">
              {ids.post && <Link href={`/report/${ids.post}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">{t("Open the report", "Abrir o laudo")}</Link>}
              {ids.report && <Link href={`/report/${ids.report}`} className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white">{t("Open the report of the linked page", "Abrir o laudo da página do link")}</Link>}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-4 rounded-3xl border border-line bg-card p-6 shadow-sm">
          <h2 className="text-xl font-semibold">{t("New check", "Nova checagem")}</h2>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} maxLength={3000} placeholder={t("Paste a link (https://…) or the text of any content", "Cole o link de um conteúdo (https://…) ou o texto de um post")} className="w-full rounded-2xl border border-line p-4 text-sm" />
          <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} placeholder={t("Author or account, optional (e.g. @handle)", "Autor ou conta, opcional (ex.: @perfil)")} className="rounded-2xl border border-line bg-background px-4 py-3 text-sm" />
          <BlockPicker />
          <div className="flex flex-wrap gap-3">
            <button onClick={() => run(false)} disabled={busy || !input.trim()} className="rounded-full border border-accent px-5 py-2 font-medium text-accent disabled:opacity-50">
              {t("Check content", "Checar conteúdo")}
            </button>
            <button onClick={() => run(true)} disabled={busy || !input.trim()} className="rounded-full bg-accent px-5 py-2 font-medium text-white disabled:opacity-50">
              {t("Check content and authors", "Checar conteúdo e autores")}
            </button>
          </div>
          {busy && <p className="text-sm text-ink-soft">{t("Checking… this can take up to a minute.", "Checando… pode levar até um minuto.")}</p>}
          <p className="text-xs text-ink-soft">{t("Content: the numbers and facts in the text. Authors: also who published it, the outlet and their past checks.", "Conteúdo: os números e fatos do texto. Autores: também quem publicou, o veículo e as checagens anteriores.")}</p>
          {error && <p className="text-sm text-warn">{error}</p>}
        </section>

      </main>

      <footer className="border-t border-line px-6 py-6 text-center text-xs text-ink-soft">
        {t("Not investment advice. DAMMA verifies factual claims against public data only.", "Não é recomendação de investimento. A DAMMA checa afirmações factuais só com dados públicos.")}{" "}
        <a href="https://www.coingecko.com" className="underline">{t("Data provided by CoinGecko", "Dados fornecidos pela CoinGecko")}</a>.
      </footer>
    </div>
  );
}
