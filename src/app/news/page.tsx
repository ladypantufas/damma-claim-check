// DAMMA News (14/12/2026, Bianca): a News tab inside DAMMA, to show wallets such as the big Solana
// wallets how DAMMA could live inside theirs. Real public content captured from Farcaster, with
// the DAMMA seal on what was checked; the @damma call is in the comments. Nobody connects their
// own wallet. The frame on the side is a proposal for partner wallets, said as such.

import { Suspense } from "react";
import NewsFeed from "@/components/NewsFeed";
import PartnerBlock from "@/components/PartnerBlock";
import WalletModuleExample from "@/components/WalletModuleExample";
import { T } from "@/lib/i18n";
import { CAPTURED_AT, CAPTURE_SOURCE } from "@/lib/wallet/feed";

export default function NewsPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">DAMMA News</h1>
        <p className="text-ink-soft">
          <T
            en={`Real public content from ${CAPTURE_SOURCE}, captured on ${CAPTURED_AT.slice(0, 10)}. Each one links to the original. Call @damma in the comments to check it; checked content gets the DAMMA seal.`}
            pt={`Conteúdos públicos reais do Farcaster (canais públicos /solana e /memecoins), capturados em ${CAPTURED_AT.slice(8, 10)}/${CAPTURED_AT.slice(5, 7)}/${CAPTURED_AT.slice(0, 4)}. Cada um tem link para o original. Chame @damma nos comentários para checar; o que foi checado ganha o selo DAMMA.`}
          />
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
        <NewsFeed />
        <aside className="flex flex-col gap-6 lg:sticky lg:top-6">
          <Suspense fallback={null}>
            <WalletModuleExample />
          </Suspense>
        </aside>
      </div>

      <PartnerBlock />
    </main>
  );
}
