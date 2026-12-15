// Authors in the Compliance block (15/12/2026, Bianca: "pedi pra puxar sobre autores e não veio
// nada"). Runs when the person asks to check content and authors. Lists who signs the content (page
// metadata, byline in the text, handle typed by the person) and the outlet, then reads each name
// in the CVM registry of securities consultants and the count of earlier reports in this database.
// Context, never a verdict about a person: a name match is only a match of names, and not being in
// the registry is not an irregularity by itself (journalists and analysts are not in it).

import { tr, type ReportLang } from "../lang";
import { CVM_CONSULTANTS_SOURCE, findConsultant, type ConsultantRecord } from "../cvm/consultants";

export type CvmLookup = "registered_active" | "registered_inactive" | "not_found" | "not_checked";

export interface AuthorItem {
  name: string;
  kind: "person" | "outlet" | "handle";
  /** Where the name comes from. */
  from: string;
  cvm: { result: CvmLookup; record: ConsultantRecord | null; detail: string };
}

export interface AuthorsSection {
  items: AuthorItem[];
  /** Earlier reports of the same outlet or handle in this database. */
  history: string | null;
  recommendations: number;
  source: string;
  note: string;
}

export interface AuthorInputs {
  pageAuthors: string[];
  structuredAuthor: string | null;
  metaAuthor: string | null;
  bylineInText: string | null;
  handle: string | null;
  siteName: string | null;
  outlet: string | null;
  history: string | null;
  recommendations: number;
}

const ACTIVE = /FUNCIONAMENTO NORMAL/i;
const br = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

/** Names to read, without repeats (case and accents ignored). */
export function authorNames(a: AuthorInputs, lang: ReportLang = "en"): Omit<AuthorItem, "cvm">[] {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const out: Omit<AuthorItem, "cvm">[] = [];
  const key = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const add = (name: string | null, kind: AuthorItem["kind"], from: string) => {
    const n = name?.replace(/\s+/g, " ").trim();
    if (!n || n.length < 3 || out.some((o) => key(o.name) === key(n))) return;
    out.push({ name: n, kind, from });
  };
  for (const n of a.pageAuthors) add(n, "person", t("author declared by the page", "autor declarado pela página"));
  add(a.structuredAuthor, "person", t("author in the page's structured data", "autor nos dados estruturados da página"));
  add(a.metaAuthor, "person", t("author in the page's meta tags", "autor nas meta tags da página"));
  add(a.bylineInText, "person", t("byline in the text", "assinatura no texto"));
  add(a.handle, "handle", t("account typed by you", "conta informada por você"));
  add(a.siteName ?? a.outlet, "outlet", t("outlet of the link", "veículo do link"));
  return out;
}

export function authorsSection(a: AuthorInputs, registry: ConsultantRecord[] | null, lang: ReportLang = "en"): AuthorsSection {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const items: AuthorItem[] = authorNames(a, lang).map((it) => {
    if (it.kind === "handle")
      return { ...it, cvm: { result: "not_checked" as const, record: null, detail: t("The CVM registry lists names, not social media accounts, so an account cannot be read in it.", "O cadastro da CVM lista nomes, não contas de redes sociais, então uma conta não pode ser lida nele.") } };
    if (!registry) return { ...it, cvm: { result: "not_checked" as const, record: null, detail: t("The CVM registry could not be read now.", "Não foi possível ler o cadastro da CVM agora.") } };
    const hits = findConsultant(registry, it.name, it.kind === "outlet" ? "company" : "person");
    const r = hits.find((h) => ACTIVE.test(h.status)) ?? hits[0] ?? null;
    if (!r)
      return {
        ...it,
        cvm: {
          result: "not_found" as const,
          record: null,
          detail: t(
            `No securities consultant with this name in the CVM registry. That is not an irregularity by itself: journalists, outlets and analysts are not in this registry.`,
            `Nenhum consultor de valores mobiliários com este nome no cadastro da CVM. Isso não é irregularidade por si só: jornalistas, veículos e analistas não estão neste cadastro.`,
          ),
        },
      };
    const active = ACTIVE.test(r.status);
    const who = r.kind === "company" ? `${r.name}${r.cnpj ? ` (CNPJ ${r.cnpj})` : ""}` : r.name;
    return {
      ...it,
      cvm: {
        result: active ? ("registered_active" as const) : ("registered_inactive" as const),
        record: r,
        detail: active
          ? t(`Same name as a securities consultant registered with CVM: ${who}, status "${r.status}" since ${br(r.registered_on)}. A same name does not prove it is the same ${r.kind === "company" ? "company" : "person"}.`, `Mesmo nome de consultor de valores mobiliários registrado na CVM: ${who}, situação "${r.status}" desde ${br(r.registered_on)}. Mesmo nome não prova que é a mesma ${r.kind === "company" ? "empresa" : "pessoa"}.`)
          : t(`Same name as a CVM securities consultant record with status "${r.status}"${r.cancelled_on ? ` since ${br(r.cancelled_on)}` : ""}: ${who}. A same name does not prove it is the same ${r.kind === "company" ? "company" : "person"}.`, `Mesmo nome de um registro de consultor de valores mobiliários na CVM com situação "${r.status}"${r.cancelled_on ? ` desde ${br(r.cancelled_on)}` : ""}: ${who}. Mesmo nome não prova que é a mesma ${r.kind === "company" ? "empresa" : "pessoa"}.`),
      },
    };
  });
  return {
    items,
    history: a.history,
    recommendations: a.recommendations,
    source: CVM_CONSULTANTS_SOURCE,
    note:
      a.recommendations > 0
        ? t(
            "The content recommends buying or selling. Securities consulting needs CVM authorization (Resolução CVM 19/2021); analysts are accredited by another entity (Resolução CVM 20/2021) and are not in this registry. Context, never a verdict about a person.",
            "O conteúdo recomenda compra ou venda. Consultoria de valores mobiliários precisa de autorização da CVM (Resolução CVM 19/2021); analistas são credenciados por outra entidade (Resolução CVM 20/2021) e não estão neste cadastro. Contexto, nunca um veredito sobre uma pessoa.",
          )
        : t("Context, never a verdict about a person.", "Contexto, nunca um veredito sobre uma pessoa."),
  };
}
