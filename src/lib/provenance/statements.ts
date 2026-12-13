// Step 3 of the DAMMA method: who is quoted in the text, and which sentences are
// opinions or predictions (any subject, not only markets). One small model call;
// the text is split into numbered sentences and the model answers numbers and
// names only. Every name and role must be written in that sentence, or it is dropped.
// Model: Groq openai/gpt-oss-120b (free plan). gpt-oss-20b refused this task on a real
// article (12/12/2026). Approved by the team 12/12/2026.

import { isDailyQuota, reasoningFields } from "../claims/groq";
import { cacheGet, cacheKey, cacheSet } from "../claims/cache";
import { splitSentences } from "./context";

// Measured 12/13/2026 on the BBC text: "low" found 5 of 14 attributed statements and 12 of 32 opinions,
// so this call keeps "medium" (about 3,000 output tokens instead of 800). Extraction keeps "low" (10/10).
const STATEMENTS_EFFORT = "medium" as const;
export const statementsModel = () => process.env.GROQ_STATEMENTS_MODEL?.trim() || "openai/gpt-oss-120b";

export interface AttributedStatement {
  quote: string;
  speaker: string;
  role: string | null;
  /**
   * "interested_source": the speaker is a partner, founder, executive or spokesperson of a
   * company the text is about, or the company itself. Like a conflict of interest: a
   * description of who speaks, never a judgment of the person.
   */
  interested_source: boolean;
  /** Structured method only: confidence the model declared (0 to 1), not calibrated. */
  confidence?: number;
  /** Structured method only: confidence below the review threshold. */
  needs_review?: boolean;
}

/** CF1 of the journalistic block (haka of November 2026): verifiable factual statements. */
export const FACT_KINDS = ["number", "date", "action", "role", "event"] as const;
export interface FactStatement {
  quote: string;
  kind: (typeof FACT_KINDS)[number];
}

export interface StatementsResult {
  status: "checked" | "not_checked";
  detail: string;
  attributed: AttributedStatement[];
  opinions: string[];
  /** Up to 5, most relevant first. Missing in results saved before this field. */
  facts?: FactStatement[];
  model: string | null;
  /** "structured-v1" when the closed-question method ran (structured/statements.ts); missing for the previous call. */
  method?: string;
}

const URL = "https://api.groq.com/openai/v1/chat/completions";
// Corporate roles. A role only counts when the model also says the speaker is an insider of a
// company the text is about. Generic roles ("gerente de projetos do Instituto") stay out, because
// the model also marks researchers as insiders (InfoMoney, 12/12/2026). A manager or director
// counts only in a commercial area (F18, Bloomberg Línea 13/12/2026: "diretora de parcerias da
// Keenon", "gerente sênior de vendas" were missed).
const INTERESTED_ROLE =
  /(?<![\p{L}])(ceo|cfo|cto|coo|cmo|founder|co-?founder|partner|executive|director of the company|spokes(?:person|man|woman)|owner|chair(?:man|woman)?|president of the company|s[oó]ci[oa]|fundador[a]?|cofundador[a]?|executiv[oa]|porta-voz|dono|dona|diretor[a]? da empresa|presidente da empresa)(?![\p{L}])/iu;
const COMMERCIAL_ROLE =
  /(?<![\p{L}])(diretor[a]?|gerente|head|manager|director|vice-presidente|vice president|vp|chefe|superintendente)(?![\p{L}])[^,;]{0,40}?(?<![\p{L}])(vendas|comercial|parcerias|marketing|neg[oó]cios|opera[cç][oõ]es|sales|partnerships|business|operations)(?![\p{L}])/iu;
const isInterestedRole = (role: string) => INTERESTED_ROLE.test(role) || COMMERCIAL_ROLE.test(role);
export const SPOKESPERSON = /(?<![\p{L}])(porta-voz|representante|spokes(?:person|man|woman)|representative)(?![\p{L}])/iu;

export function buildStatementsPrompt(sentences: string[]): string {
  return `Below are the numbered sentences of one news text or post.
1. "attributed": sentences that report what a named person or organization said, stated or declared
   ("said X", "according to X", "X declared", "disse X", "afirmou X", "segundo X"). Only real people or real
   organizations: never a fictional character, a chatbot persona or an AI character. An unnamed spokesperson or
   representative of a named organization counts ("um porta-voz da Empresa X afirma"): speaker = those words as
   written, for example "porta-voz da Empresa X". For each: the sentence
   number, "speaker" (the name exactly as written), "role" (the role or title exactly as written in that
   sentence, before or after the name, for example "diretora do Programa X" or "professora de Direito"; or null),
   and "speaker_is_company_insider": true only if the speaker is a partner, founder, executive, employee or
   spokesperson of a company the text is about, or is that company itself.
2. "opinions": numbers of sentences that are opinions, predictions or judgments (by anyone), not facts.
   NOT opinions: a rule set by a law or regulation with its date ("from 2027, tax X replaces Y"), and an action
   a company, bank, government or authority took or announced (cut a price target, raised rates, approved a bill).
   Those are facts. A prediction is only what someone expects, forecasts or estimates will happen.
3. "facts": up to 5 sentences with the most relevant verifiable facts, most relevant first: a fact with a
   number, a date, an action, a role or an event that could be checked in a public source. For each: "n"
   and "kind": number | date | action | role | event. Never an opinion.
Answer only with JSON: {"attributed": [{"n": 1, "speaker": "...", "role": "...", "speaker_is_company_insider": false}], "opinions": [2], "facts": [{"n": 3, "kind": "number"}]}.

${sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
}

/** A sentence with fewer than 3 words once dates and numbers are removed, such as "9 novembro 2026". */
export const isBareDate = (q: string) =>
  q.replace(/\d+/g, " ").split(/[^\p{L}]+/u).filter((x) => x.length > 2 && !/^(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|january|february|march|april|may|june|july|august|september|october|november|december|de|of)$/i.test(x)).length < 3;

/** Insider only when the model says so AND the written role supports it, or the speaker is the company itself (no role, no person words). */
export function insiderFlag(modelSaysInsider: boolean, role: string | null, speaker: string): boolean {
  return modelSaysInsider && (role ? isInterestedRole(role) : INTERESTED_ROLE.test(speaker) || !/\s/.test(speaker) || /^(a|o|the)\s/i.test(speaker));
}

/** Rules applied to the whole list after reading the model: shared roles and one flag per person. Changes the list in place. */
export function finishAttributed(attributed: AttributedStatement[]): void {
  // A role written in another sentence for the same speaker (full name or surname) is reused.
  for (const a of attributed) {
    if (a.role) continue;
    const last = a.speaker.split(/\s+/).pop()!.toLowerCase();
    const same = attributed.find((b) => b.role && (b.speaker.toLowerCase() === a.speaker.toLowerCase() || b.speaker.split(/\s+/).pop()!.toLowerCase() === last));
    if (same) a.role = same.role;
  }
  // The same person gets the same flag in every sentence (F18, Bloomberg Línea 13/12/2026:
  // "Kellie Tang" not interested and "Tang" interested). Grouped by surname; any "interested" wins.
  const surname = (x: string) => x.split(/\s+/).pop()!.toLowerCase();
  for (const a of attributed) {
    if (attributed.some((b) => b.interested_source && surname(b.speaker) === surname(a.speaker))) a.interested_source = true;
  }
  // A spokesperson of an organization that is itself an interested source is one too
  // ("porta-voz da Character.ai" when "Character.ai" is interested, BBC 13/12/2026).
  for (const a of attributed) {
    if (a.interested_source || !SPOKESPERSON.test(a.speaker)) continue;
    if (attributed.some((b) => b.interested_source && b !== a && a.speaker.toLowerCase().includes(b.speaker.toLowerCase()))) a.interested_source = true;
  }
}

/** Keep only entries whose sentence exists and whose speaker (and role) are written in it. */
export function readStatements(raw: unknown, sentences: string[]): Pick<StatementsResult, "attributed" | "opinions" | "facts"> {
  const o = (raw ?? {}) as { attributed?: unknown; opinions?: unknown; facts?: unknown };
  const valid = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= sentences.length;
  const attributed: AttributedStatement[] = [];
  for (const a of Array.isArray(o.attributed) ? o.attributed : []) {
    const x = a as { n?: unknown; speaker?: unknown; role?: unknown; speaker_is_company_insider?: unknown };
    if (!valid(x.n) || typeof x.speaker !== "string" || !x.speaker.trim()) continue;
    const quote = sentences[x.n - 1];
    let speaker = x.speaker.trim();
    if (!quote.toLowerCase().includes(speaker.toLowerCase())) {
      // The model often writes the full name when the sentence has only the surname ("segundo Schroeder").
      // Keep it with the name as written in the sentence; the role is reused below (fix 12/12/2026).
      const last = speaker.split(/\s+/).pop()!;
      const esc = last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (last.length < 3 || !new RegExp(`(?<!\\p{L})${esc}(?!\\p{L})`, "iu").test(quote)) continue; // name must be in the sentence
      speaker = last;
    }
    const role = typeof x.role === "string" && x.role.trim() && quote.toLowerCase().includes(x.role.trim().toLowerCase()) ? x.role.trim() : null;
    const insider = insiderFlag(x.speaker_is_company_insider === true, role, speaker);
    if (!attributed.some((s) => s.quote === quote && s.speaker === speaker)) attributed.push({ quote, speaker, role, interested_source: insider });
  }
  finishAttributed(attributed);
  const opinions = [...new Set((Array.isArray(o.opinions) ? o.opinions : []).filter(valid))].sort((a, b) => a - b).map((n) => sentences[n - 1]);
  const facts: FactStatement[] = [];
  for (const f of Array.isArray(o.facts) ? o.facts : []) {
    const x = f as { n?: unknown; kind?: unknown };
    if (!valid(x.n) || !FACT_KINDS.includes(x.kind as FactStatement["kind"])) continue;
    const quote = sentences[x.n - 1];
    if (opinions.includes(quote) || facts.some((y) => y.quote === quote)) continue; // an opinion is never a fact
    if (isBareDate(quote)) continue; // a date alone (a dateline) is not a fact
    if (facts.length < 5) facts.push({ quote, kind: x.kind as FactStatement["kind"] });
  }
  return { attributed, opinions, facts };
}

export async function checkStatements(text: string): Promise<StatementsResult> {
  // Closed questions over a state built by fixed rules (approved 13/12/2026). STRUCTURED_STATEMENTS=off = previous call.
  if (process.env.STRUCTURED_STATEMENTS?.trim().toLowerCase() !== "off") {
    const { checkStatementsStructured } = await import("../structured/statements");
    return checkStatementsStructured(text);
  }
  const sentences = splitSentences(text);
  const model = statementsModel();
  if (sentences.length === 0) return { status: "not_checked", detail: "Empty text.", attributed: [], opinions: [], model: null };
  const key = cacheKey({ model, promptVersion: "stm-" + buildStatementsPrompt([]).length, text });
  const cached = await cacheGet<StatementsResult>(key);
  if (cached) return cached;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.GROQ_API_KEY) headers.authorization = `Bearer ${process.env.GROQ_API_KEY}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ model, temperature: 0, ...reasoningFields(model, STATEMENTS_EFFORT), max_completion_tokens: 8000, messages: [{ role: "user", content: buildStatementsPrompt(sentences) }], response_format: { type: "json_object" } }),
      });
      if (res.status === 429) {
        const body = await res.text().catch(() => "");
        if (isDailyQuota(body)) return { status: "not_checked", detail: "Model daily quota reached; it resets within 24 hours.", attributed: [], opinions: [], model };
        if (attempt >= 4) return { status: "not_checked", detail: "Model rate limit.", attributed: [], opinions: [], model };
        // Free plan: 8,000 tokens per minute; a long article uses about 6,000 here.
        await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get("retry-after")) * 1000 || 20_000, 60_000)));
        continue;
      }
      if (!res.ok) return { status: "not_checked", detail: `Model returned HTTP ${res.status}.`, attributed: [], opinions: [], model };
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const r = readStatements(JSON.parse(body.choices?.[0]?.message?.content ?? "{}"), sentences);
      const result: StatementsResult = {
        status: "checked",
        detail: `${r.attributed.length} statement(s) attributed to people or organizations; ${r.attributed.filter((a) => a.interested_source).length} from an interested source.`,
        ...r,
        model: `groq:${model}`,
      };
      await cacheSet(key, result);
      return result;
    } catch (e) {
      return { status: "not_checked", detail: `Model call failed (${(e as Error).name}).`, attributed: [], opinions: [], model };
    }
  }
  return { status: "not_checked", detail: "Model rate limit.", attributed: [], opinions: [], model };
}
