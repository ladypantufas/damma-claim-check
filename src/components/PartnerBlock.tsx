// "For partner wallets" (14/12/2026, Bianca): what a partnership would give a wallet and how it
// would plug in. A proposal, said as such: no partnership exists today. Nobody connects their own
// wallet to DAMMA; the wallet is the one that integrates DAMMA.

import { T } from "@/lib/i18n";

const OFFER: [string, string][] = [
  ["DAMMA seal on the content its users see, linking to the public report", "Selo DAMMA nos conteúdos que os usuários veem, com link para o laudo público"],
  ["Public report in three blocks: Journalistic, FinaNews and Compliance", "Laudo público em três blocos: Jornalístico, FinaNews e Compliance"],
  ["Each report's fingerprint registered on Solana, which anyone can verify", "Impressão digital de cada laudo registrada na Solana, que qualquer pessoa confere"],
];
const HOW: [string, string][] = [
  ["Widget: the News module ready to embed, with the seal and the @damma call", "Widget: o módulo de News pronto para embutir, com o selo e a chamada @damma"],
  ["API: the wallet sends the content and receives the result and the report link", "API: a carteira envia o conteúdo e recebe o resultado e o link do laudo"],
];

export default function PartnerBlock({ dark = false }: { dark?: boolean }) {
  const soft = dark ? "text-white/75" : "text-ink-soft";
  return (
    <section className={`flex flex-col gap-4 rounded-sm p-6 md:p-8 ${dark ? "bg-petrol text-white" : "border border-line bg-card"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-2xl font-semibold"><T en="For partner wallets" pt="Para carteiras parceiras" /></h2>
        <span className={`rounded-sm px-2.5 py-0.5 text-xs font-medium ${dark ? "bg-white/15" : "bg-accent-soft text-accent"}`}><T en="Proposal" pt="Proposta" /></span>
      </div>
      <p className={`text-sm ${soft}`}>
        <T
          en="DAMMA can live inside any wallet's News tab. The wallet integrates DAMMA; its users never connect a wallet to DAMMA."
          pt="A DAMMA pode morar dentro da aba News de qualquer carteira. Quem integra é a carteira; o usuário nunca conecta a própria carteira à DAMMA."
        />
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-sm font-semibold"><T en="What the wallet gets" pt="O que a carteira recebe" /></p>
          <ul className={`list-disc space-y-1 pl-5 text-sm ${soft}`}>{OFFER.map(([en, pt]) => <li key={en}><T en={en} pt={pt} /></li>)}</ul>
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold"><T en="How it would plug in" pt="Como seria a integração" /></p>
          <ul className={`list-disc space-y-1 pl-5 text-sm ${soft}`}>{HOW.map(([en, pt]) => <li key={en}><T en={en} pt={pt} /></li>)}</ul>
        </div>
      </div>
    </section>
  );
}
