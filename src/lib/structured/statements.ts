// Structured extraction, step 2 of 2: closed questions. The model receives the state built by
// fixed rules (state.ts) and only answers typed questions about its ids: a choice among fixed
// options, a yes or no, and a self-declared confidence from 0 to 1. It writes no free text, so
// every quote, name and role in the report comes from the text itself.
// Replaces the free-form statements call of step 3 (F31: 9 to 15 statements on the same text).
// STRUCTURED_STATEMENTS=off goes back to the previous call (plan B for the demo).
// Approved by Bianca on 13/12/2026 (proposal v0.1, phase A).

import { cacheGet, cacheKey, cacheSet } from "../claims/cache";
import { isDailyQuota, reasoningFields } from "../claims/groq";
import {
  FACT_KINDS,
  SPOKESPERSON,
  finishAttributed,
  insiderFlag,
  isBareDate,
  statementsModel,
  type AttributedStatement,
  type FactStatement,
  type StatementsResult,
} from "../provenance/statements";
import { buildState, type State } from "./state";

export const SENTENCE_KINDS = ["fact", "opinion", "prediction", "other"] as const;
/** Below this self-declared confidence an answer is marked for review. An estimate, to calibrate on the golden cases. */
export const REVIEW_BELOW = 0.6;
/** Bump when the questions or the way answers are read change. */
export const STRUCTURED_VERSION = "structured-v2";

const URL = "https://api.groq.com/openai/v1/chat/completions";
// Measured on 13/12/2026 before choosing; see the pull request. Closed questions need less reasoning.
const EFFORT = (process.env.STRUCTURED_EFFORT?.trim().toLowerCase() === "medium" ? "medium" : "low") as "low" | "medium";

export const structuredEnabled = () => process.env.STRUCTURED_STATEMENTS?.trim().toLowerCase() !== "off";

/** Speakers found by rule, one per person: "Kellie Tang" and "Tang" are asked once, under the longer name. */
export function ruleSpeakers(state: State): { id: string; name: string; also: string[] }[] {
  const names = [...new Set(state.statements.map((f) => f.speaker_by_rule).filter((x): x is string => !!x))];
  const surname = (n: string) => n.split(/\s+/).pop()!.toLowerCase();
  const groups: string[][] = [];
  for (const n of names.sort((a, b) => b.length - a.length)) {
    const g = groups.find((x) => surname(x[0]) === surname(n));
    if (g) g.push(n);
    else groups.push([n]);
  }
  return groups.map((g, i) => ({ id: `K${i + 1}`, name: g[0], also: g.slice(1) }));
}

export function buildStructuredPrompt(state: State): string {
  const sentences = state.sentences.map((s) => `${s.id}. ${s.text}`).join("\n");
  const names = state.names.length ? state.names.map((p) => `${p.id}: ${p.name}${p.role ? ` (${p.role})` : ""}`).join("\n") : "(none)";
  const speakers = ruleSpeakers(state);
  const spk = speakers.length
    ? speakers.map((k) => {
        const role = state.names.find((p) => p.name === k.name)?.role;
        return `${k.id}: ${k.name}${k.also.length ? ` (also written ${k.also.join(", ")})` : ""}${role ? `, ${role}` : ""}`;
      }).join("\n")
    : "(none)";
  const open = state.statements.filter((f) => !f.speaker_by_rule);
  const statements = open.length ? open.map((f) => `${f.id}: ${f.text.replace(/\s+/g, " ")}`).join("\n") : "(none)";
  return `You answer closed questions about the items of one news text. Never write free text: only ids, the given options, true or false, and a confidence from 0 to 1.

SENTENCES
${sentences}

NAMES found in the text
${names}

SPEAKERS (people or organizations the text quotes, found by rule)
${spk}

OPEN STATEMENTS (may report what someone said; the speaker is not written by name)
${statements}

QUESTIONS
1. "sentences": for EVERY sentence id, "kind" = fact | opinion | prediction | other.
   opinion = a judgment or view (by anyone). prediction = what someone expects, forecasts or estimates will happen.
   other = page navigation, captions, headings. A rule set by a law with its date, and an action a company, bank,
   government or authority took or announced, are facts.
2. "top_facts": up to 5 sentence ids with the most relevant verifiable facts (a number, a date, an action, a role or an
   event that could be checked in a public source), most relevant first, each with "fact_kind" = number | date | action | role | event.
3. "speakers": for EVERY speaker id, "insider": true only if the speaker is a partner, founder, executive, employee or
   spokesperson of a company the text is about, or is that company itself.
4. "statements": for EVERY open statement id:
   "is_statement": true only if it reports what a real person or a real organization said, stated or declared
   (never a fictional character, an AI persona, or a word like "conforme a capacidade" that only means "depending on").
   "speaker": the NAME id (P...) or SPEAKER id (K...) it refers to. "segundo ele" and "explicou a executiva" point to a
   person named earlier; "informou a empresa", "segundo a fabricante" point to the company named earlier (its NAME id).
   "unnamed" only for a group or an unnamed person ("segundo os sócios", "um porta-voz").
   "insider": as in question 3.
5. "confidence" for every answer: how sure you are, from 0 to 1.`;
}

/** JSON schema with the ids and options of this text, so the model can only choose among them. */
export function structuredSchema(state: State) {
  const sIds = state.sentences.map((s) => s.id);
  const fIds = state.statements.filter((f) => !f.speaker_by_rule).map((f) => f.id);
  const kIds = ruleSpeakers(state).map((k) => k.id);
  const speakers = [...state.names.map((p) => p.id), ...ruleSpeakers(state).map((k) => k.id), "unnamed"];
  const ids = (list: string[]) => (list.length ? { type: "string", enum: list } : { type: "string" });
  return {
    type: "object",
    properties: {
      sentences: {
        type: "array",
        items: {
          type: "object",
          properties: { id: ids(sIds), kind: { type: "string", enum: [...SENTENCE_KINDS] }, confidence: { type: "number" } },
          required: ["id", "kind", "confidence"],
          additionalProperties: false,
        },
      },
      top_facts: {
        type: "array",
        items: {
          type: "object",
          properties: { id: ids(sIds), fact_kind: { type: "string", enum: [...FACT_KINDS] } },
          required: ["id", "fact_kind"],
          additionalProperties: false,
        },
      },
      speakers: {
        type: "array",
        items: {
          type: "object",
          properties: { id: ids(kIds), insider: { type: "boolean" }, confidence: { type: "number" } },
          required: ["id", "insider", "confidence"],
          additionalProperties: false,
        },
      },
      statements: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: ids(fIds),
            is_statement: { type: "boolean" },
            speaker: { type: "string", enum: speakers },
            insider: { type: "boolean" },
            confidence: { type: "number" },
          },
          required: ["id", "is_statement", "speaker", "insider", "confidence"],
          additionalProperties: false,
        },
      },
    },
    required: ["sentences", "top_facts", "speakers", "statements"],
    additionalProperties: false,
  };
}

export interface StructuredAnswerStats {
  /** Answers that pointed to an id or an option that does not exist, and were dropped. */
  dropped: number;
  /** Items the model did not answer. */
  unanswered: number;
  /** Answers below REVIEW_BELOW. */
  low_confidence: number;
}

const conf = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null);
const SPOKESPERSON_PHRASE = /(?<![\p{L}])(?:porta-voz|representante|spokes(?:person|man|woman)|representative)(?:\s+(?:d[aoe]s?|of(?: the)?)\s+[\p{Lu}][\p{L}\p{M}.&-]*(?:\s+[\p{Lu}][\p{L}\p{M}.&-]*)*)?/u;

/** Reads the model's answers against the state. Anything outside the ids and options is dropped. */
export function readStructured(raw: unknown, state: State): Pick<StatementsResult, "attributed" | "opinions" | "facts"> & { stats: StructuredAnswerStats } {
  const o = (raw ?? {}) as { sentences?: unknown; top_facts?: unknown; speakers?: unknown; statements?: unknown };
  const stats: StructuredAnswerStats = { dropped: 0, unanswered: 0, low_confidence: 0 };
  const sById = new Map(state.sentences.map((s) => [s.id, s]));
  const fById = new Map(state.statements.map((f) => [f.id, f]));
  const pById = new Map(state.names.map((p) => [p.id, p]));

  const kinds = new Map<string, string>();
  for (const a of Array.isArray(o.sentences) ? o.sentences : []) {
    const x = a as { id?: unknown; kind?: unknown; confidence?: unknown };
    if (typeof x.id !== "string" || !sById.has(x.id) || !SENTENCE_KINDS.includes(x.kind as never) || kinds.has(x.id)) {
      stats.dropped++;
      continue;
    }
    kinds.set(x.id, x.kind as string);
    if ((conf(x.confidence) ?? 1) < REVIEW_BELOW) stats.low_confidence++;
  }
  stats.unanswered += state.sentences.length - kinds.size;
  const opinions = state.sentences.filter((s) => kinds.get(s.id) === "opinion" || kinds.get(s.id) === "prediction").map((s) => s.text);

  const facts: FactStatement[] = [];
  for (const a of Array.isArray(o.top_facts) ? o.top_facts : []) {
    const x = a as { id?: unknown; fact_kind?: unknown };
    const s = typeof x.id === "string" ? sById.get(x.id) : undefined;
    if (!s || !FACT_KINDS.includes(x.fact_kind as never)) {
      stats.dropped++;
      continue;
    }
    if (kinds.get(s.id) !== "fact" && kinds.has(s.id)) continue; // an opinion is never a fact
    if (opinions.includes(s.text) || facts.some((f) => f.quote === s.text) || isBareDate(s.text)) continue;
    if (facts.length < 5) facts.push({ quote: s.text, kind: x.fact_kind as FactStatement["kind"] });
  }

  // Speakers found by rule: one insider answer per person.
  const speakers = ruleSpeakers(state);
  const insiderOf = new Map<string, { insider: boolean; confidence: number | null }>();
  for (const a of Array.isArray(o.speakers) ? o.speakers : []) {
    const x = a as { id?: unknown; insider?: unknown; confidence?: unknown };
    const k = speakers.find((y) => y.id === x.id);
    if (!k || insiderOf.has(k.name)) {
      stats.dropped++;
      continue;
    }
    const v = { insider: x.insider === true, confidence: conf(x.confidence) };
    if ((v.confidence ?? 1) < REVIEW_BELOW) stats.low_confidence++;
    for (const n of [k.name, ...k.also]) insiderOf.set(n, v);
  }
  stats.unanswered += speakers.filter((k) => !insiderOf.has(k.name)).length;

  const attributed: AttributedStatement[] = [];
  const roleOf = (name: string) => {
    const k = speakers.find((y) => y.name === name || y.also.includes(name));
    return state.names.find((p) => p.name === name)?.role ?? (k ? state.names.find((p) => p.name === k.name)?.role ?? null : null);
  };
  for (const f of state.statements) {
    if (!f.speaker_by_rule) continue;
    const speaker = f.speaker_by_rule;
    const role = roleOf(speaker);
    const ans = insiderOf.get(speaker);
    if (attributed.some((s) => s.quote === f.text && s.speaker === speaker)) continue;
    const item: AttributedStatement = { quote: f.text, speaker, role, interested_source: insiderFlag(ans?.insider === true, role, speaker) };
    if (ans?.confidence != null) item.confidence = ans.confidence;
    if (ans?.confidence != null && ans.confidence < REVIEW_BELOW) item.needs_review = true;
    attributed.push(item);
  }
  const answered = new Set<string>();
  for (const a of Array.isArray(o.statements) ? o.statements : []) {
    const x = a as { id?: unknown; is_statement?: unknown; speaker?: unknown; insider?: unknown; confidence?: unknown };
    const f = typeof x.id === "string" ? fById.get(x.id) : undefined;
    const kAsName = typeof x.speaker === "string" ? speakers.find((k) => k.id === x.speaker)?.name : undefined;
    if (kAsName) x.speaker = state.names.find((p) => p.name === kAsName)?.id ?? x.speaker;
    if (!f || f.speaker_by_rule || answered.has(f.id) || typeof x.speaker !== "string" || (x.speaker !== "unnamed" && !pById.has(x.speaker))) {
      stats.dropped++;
      continue;
    }
    answered.add(f.id);
    const c = conf(x.confidence);
    if ((c ?? 1) < REVIEW_BELOW) stats.low_confidence++;
    if (x.is_statement !== true) continue;
    let speaker: string;
    let role: string | null = null;
    if (x.speaker === "unnamed") {
      // An unnamed spokesperson of a named organization counts, with the words as written ("porta-voz da Character.ai").
      const m = SPOKESPERSON.test(f.text) ? SPOKESPERSON_PHRASE.exec(f.text) : null;
      if (!m) continue;
      speaker = m[0].trim();
    } else {
      const p = pById.get(x.speaker)!;
      speaker = p.name;
      role = roleOf(p.name);
    }
    if (attributed.some((s) => s.quote === f.text && s.speaker === speaker)) continue;
    const item: AttributedStatement = { quote: f.text, speaker, role, interested_source: insiderFlag(x.insider === true, role, speaker) };
    if (c !== null) item.confidence = c;
    if (c !== null && c < REVIEW_BELOW) item.needs_review = true;
    attributed.push(item);
  }
  stats.unanswered += state.statements.filter((f) => !f.speaker_by_rule).length - answered.size;
  const pos = new Map(state.statements.map((f) => [f.text, f.start]));
  attributed.sort((a, b) => (pos.get(a.quote) ?? 0) - (pos.get(b.quote) ?? 0));
  finishAttributed(attributed);
  return { attributed, opinions, facts, stats };
}

/** Step 3 with closed questions. Same result shape as the previous call, so the report does not change. */
export async function checkStatementsStructured(text: string): Promise<StatementsResult> {
  const state = buildState(text);
  const model = statementsModel();
  if (state.sentences.length === 0) return { status: "not_checked", detail: "Empty text.", attributed: [], opinions: [], model: null };
  const key = cacheKey({ model, promptVersion: `${STRUCTURED_VERSION}-${EFFORT}`, text });
  const cached = await cacheGet<StatementsResult>(key);
  if (cached) return cached;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.GROQ_API_KEY) headers.authorization = `Bearer ${process.env.GROQ_API_KEY}`;
  const fail = (detail: string): StatementsResult => ({ status: "not_checked", detail, attributed: [], opinions: [], model });
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          model,
          temperature: 0,
          ...reasoningFields(model, EFFORT),
          max_completion_tokens: 12000,
          messages: [{ role: "user", content: buildStructuredPrompt(state) }],
          response_format: { type: "json_schema", json_schema: { name: "answers", schema: structuredSchema(state) } },
        }),
      });
      if (res.status === 429) {
        const body = await res.text().catch(() => "");
        if (isDailyQuota(body)) return fail("Model daily quota reached; it resets within 24 hours.");
        if (attempt >= 4) return fail("Model rate limit.");
        await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get("retry-after")) * 1000 || 20_000, 60_000)));
        continue;
      }
      if (!res.ok) return fail(`Model returned HTTP ${res.status}.`);
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: unknown };
      const r = readStructured(JSON.parse(body.choices?.[0]?.message?.content ?? "{}"), state);
      const result: StatementsResult = {
        status: "checked",
        detail:
          `${r.attributed.length} statement(s) attributed to people or organizations; ${r.attributed.filter((a) => a.interested_source).length} from an interested source. ` +
          `Closed questions over ${state.sentences.length} sentences, ${state.statements.length} candidate statements and ${state.names.length} names found by fixed rules; ` +
          `${r.stats.low_confidence} answer(s) below ${REVIEW_BELOW} self-declared confidence, ${r.stats.unanswered} unanswered, ${r.stats.dropped} invalid and dropped.`,
        attributed: r.attributed,
        opinions: r.opinions,
        facts: r.facts,
        model: `groq:${model}`,
        method: STRUCTURED_VERSION,
      };
      await cacheSet(key, result);
      return result;
    } catch (e) {
      return fail(`Model call failed (${(e as Error).name}).`);
    }
  }
  return fail("Model rate limit.");
}
