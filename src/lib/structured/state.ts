// Structured extraction, step 1 of 2: the "state". Fixed rules (no language model) list
// the items of the text, each with an id and its position: sentences (S), names (P) and
// candidate statements (F). The model then only answers closed questions about these ids
// (structured/statements.ts). Idea inspired by Jev (TypeSafe AI): typed questions over a
// state, no free text. Approved by Bianca on 13/12/2026 (proposal v0.1, phase A).

import { isOrdinalSegundo } from "../text/attribution";
import { splitSentences } from "../provenance/context";

export interface Span {
  start: number;
  end: number;
}
export interface SentenceItem extends Span {
  id: string; // S1, S2...
  text: string;
}
export interface NameItem {
  id: string; // P1, P2...
  name: string;
  /** Role written right after the name ("Kellie Tang, diretora de parcerias da Keenon"), or null. */
  role: string | null;
  /** First position in the text. */
  start: number;
}
export interface StatementItem extends Span {
  id: string; // F1, F2...
  /** Original text of the statement: a sentence, or a quotation that spans several sentences. */
  text: string;
  /** Sentence ids (S) the statement covers. */
  sentences: string[];
  /** Name ids (P) written inside the statement or right before it. Hints only; the model chooses. */
  names_in_text: string[];
  /**
   * Speaker found by a fixed rule: a name right after the attribution word ("disse Hirsch", "segundo Kellie Tang")
   * or opening the sentence ("Michel Bernardet, da área..., cita"). Null when the sentence names nobody there
   * ("segundo ele", "explicou a executiva"): then the model chooses.
   */
  speaker_by_rule: string | null;
}
export interface State {
  sentences: SentenceItem[];
  names: NameItem[];
  statements: StatementItem[];
}

// Attribution verbs and phrases (PT and EN). "segundo" is checked against the ordinal ("o segundo dia").
// Verbs that report speech. Used after a quotation ("...", disse X), before "que" (X avalia que ...) or before a name (afirmou X).
const VERB_LIST =
  "afirm(?:ou|a|aram|am)|diss(?:e|eram)|diz(?:em)?|declar(?:ou|a)|inform(?:ou|a|aram)|explic(?:ou|a)|revel(?:ou|a)|avali(?:ou|a)|acrescent(?:ou|a)|coment(?:ou|a)|destac(?:ou|a)|ressalt(?:ou|a)|observ(?:ou|a)|contou|cit(?:ou|a)|v[eê]|ponder(?:ou|a)|alert(?:ou|a)|apont(?:ou|a)|consider(?:ou|a)|acredit(?:ou|a)|estim(?:ou|a|aram|am)|projet(?:ou|a|aram|am)|prev(?:ê|iu)|esper(?:a|ou)|recomend(?:ou|a)|said|says|told|stated|added|explained|noted|wrote|believes|expects|estimated|projected";
// Strong verbs: a name right after them is the speaker even without a quotation ("afirmou Bin Wan").
const STRONG_VERB = /^(afirm|diss|diz|declar|inform|explic|revel|acrescent|coment|ponder|alert|apont|said|says|told|stated|added|explained|noted|wrote)/i;
const SPEECH_VERB = new RegExp(`(?<![\\p{L}])(${VERB_LIST})(?![\\p{L}])`, "giu");
const SOURCE_WORD = /(?<![\p{L}])(segundo|de acordo com|conforme|according to)(?![\p{L}])/giu;
// "Para Vinicius Bazan, ...", "Na avaliação de Pedro Fontes, ...", "Na visão do especialista, ..." at the start of a sentence.
const OPINION_LEAD = /^\s*(?:para|na (?:avalia[cç][aã]o|vis[aã]o|opini[aã]o) d[eoa]s?|in the view of|for)\s+/iu;
const OPEN_QUOTE = /[“"«]/;
const CLOSE_QUOTE = /[”"»″]/;

// Words that start a sentence with a capital letter but are not names.
const NOT_NAME = new Set(
  ("a o as os um uma uns umas e é de da do das dos em no na nos nas por para pelo pela com sem sob sobre entre até após desde " +
    "que quando onde como mas se ele ela eles elas eu você nós isso isto esse essa este esta aquele aquela hoje ontem amanhã " +
    "segundo conforme muitos muitas muita muito toda todo todas todos cada alguns algumas nenhum nem outro outra outros outras " +
    "the this that these those a an in on at for from with by of and but or as it its he she they we our their " +
    "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro " +
    "segunda terça quarta quinta sexta sábado domingo leia publicidade fonte foto").split(/\s+/),
);
const CONNECTORS = /^(de|da|do|das|dos|del|van|von|di)$/i;
const CAP_WORD = /^(?:\p{Lu}[\p{L}\p{M}'’.-]*|\d+\p{L}*|[\p{Lu}\d&]{2,})$/u;
// A role must name a job or a position; otherwise "São Paulo, criada em 2024" would become a role.
const ROLE_WORD =
  /(?<![\p{L}])(diretor\w*|gerente|s[oó]ci[oa]\S*|fundador\w*|cofundador\w*|ceo|coo|cfo|cto|cmo|presidente|vice|executiv\w*|porta-voz|representante|analista|economista|professor\w*|pesquisador\w*|ministr\w*|secret[aá]ri\w*|chefe|head|coordenador\w*|[aá]rea|consultor\w*|especialista|empres[aá]ri\w*|don[oa]|l[ií]der|founder|director|manager|analyst|partner|spokes\w*|chair\w*|officer|economist|professor|researcher|strategist|estrategista)(?![\p{L}])/iu;
const ROLE_START = /^(?:\p{Ll}|[A-Z]{2,5}\b)/u;

/** Sentence items with their positions in `text` (same split as the rest of the pipeline). */
export function sentenceItems(text: string): SentenceItem[] {
  const out: SentenceItem[] = [];
  let from = 0;
  for (const s of splitSentences(text)) {
    const start = text.indexOf(s, from);
    const at = start >= 0 ? start : from;
    out.push({ id: `S${out.length + 1}`, text: s, start: at, end: at + s.length });
    from = at + s.length;
  }
  return out;
}

/** Proper names by rule: runs of capitalized words, allowing connectors ("Luis Severiano Pereira Ferreira", "Banco do Brasil"). */
export function nameItems(text: string, sentences: SentenceItem[]): NameItem[] {
  const found = new Map<string, number>();
  const midSentence = new Set<string>();
  for (const s of sentences) {
    const re = /[\p{L}\p{M}\d'’.&-]+/gu;
    const words: { w: string; i: number }[] = [];
    for (const m of s.text.matchAll(re)) words.push({ w: m[0].replace(/[.’']+$/u, ""), i: m.index ?? 0 });
    // Two words belong to one name only when a single space separates them ("Wan, COO" or "Ripardo/Bloomberg" do not).
    const joined = (a: number) => /^ $/.test(s.text.slice(words[a].i + words[a].w.length, words[a + 1].i)) && !/[.’']$/.test(s.text.slice(words[a].i, words[a].i + words[a].w.length + 1).trim());
    for (let k = 0; k < words.length; k++) {
      if (!CAP_WORD.test(words[k].w) || /^\d/.test(words[k].w)) continue;
      let j = k;
      while (j + 1 < words.length) {
        const next = words[j + 1].w;
        if (!joined(j)) break;
        if (CAP_WORD.test(next) && !/^\d+$/.test(next)) j++;
        else if (CONNECTORS.test(next) && j + 2 < words.length && joined(j + 1) && CAP_WORD.test(words[j + 2].w) && !/^\d/.test(words[j + 2].w)) j += 2;
        else break;
      }
      let parts = words.slice(k, j + 1).map((x) => x.w);
      // Drop a leading common word ("Segundo Tang" -> "Tang", "Para Bernardet" -> "Bernardet").
      while (parts.length && NOT_NAME.has(parts[0].toLowerCase())) parts = parts.slice(1);
      while (parts.length && CONNECTORS.test(parts[parts.length - 1])) parts = parts.slice(0, -1);
      if (parts.length) {
        const name = parts.join(" ");
        if (name.length >= 2 && !NOT_NAME.has(name.toLowerCase())) {
          const pos = s.start + words[k].i;
          if (!found.has(name)) found.set(name, pos);
          if (k > 0 || parts.length > 1) midSentence.add(name);
        }
      }
      k = j;
    }
  }
  // A single capitalized word seen only at the start of a sentence is usually not a name ("Hoje", "Ainda").
  let names = [...found.entries()].filter(([n]) => midSentence.has(n) || [...midSentence].some((m) => m.split(" ").includes(n)));
  // A run that starts with another name of the text is two names side by side
  // ("à Bloomberg Línea Luis Severiano Pereira Ferreira" -> "Luis Severiano Pereira Ferreira").
  const all = new Set(names.map(([n]) => n));
  names = names.map(([n, pos]): [string, number] => {
    for (const other of all) {
      if (other !== n && n.startsWith(other + " ") && n.slice(other.length + 1).split(" ").length >= 2) {
        const rest = n.slice(other.length + 1);
        const lead = /^(?:(?:de|da|do|das|dos|del|di)\s+)+/i.exec(rest)?.[0].length ?? 0;
        return [rest.slice(lead), pos + other.length + 1 + lead];
      }
    }
    return [n, pos];
  });
  const seen = new Set<string>();
  names = names.filter(([n]) => !seen.has(n) && !!seen.add(n));
  names.sort((a, b) => a[1] - b[1]);
  return names.map(([name, start], i) => ({ id: `P${i + 1}`, name, role: roleAfter(text, name), start }));
}

/** "Name, role," as written: the text after the comma, up to the next comma, period or quote mark. */
export function roleAfter(text: string, name: string): string | null {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}])${esc}\\s*,\\s*([^,.;:“”"\\n]{3,90})`, "gu"))) {
    const role = m[1].trim();
    if (ROLE_START.test(role) && ROLE_WORD.test(role) && !/^(segundo|conforme|de acordo|disse|afirmou|informou|que|e|mas)\b/i.test(role)) return role;
  }
  return null;
}

const hasAttribution = (s: string) => {
  for (const m of s.matchAll(SOURCE_WORD)) {
    if (m[1].toLowerCase() === "segundo" && isOrdinalSegundo(s, m.index ?? 0)) continue;
    if (m[1].toLowerCase() === "conforme" && !/^\s+(?:o|a|os|as)?\s*\p{Lu}/u.test(s.slice((m.index ?? 0) + m[0].length))) continue; // "conforme a capacidade"
    return true;
  }
  if (SPEECH_VERB.test(s)) return (SPEECH_VERB.lastIndex = 0), true;
  SPEECH_VERB.lastIndex = 0;
  const lead = OPINION_LEAD.exec(s);
  return !!lead && /^(?:o|a)?\s*\p{Lu}|^(?:o|a)\s+(?:especialista|analista|executiv[oa]|s[oó]ci[oa]|estrategista|diretor[a]?|economista)/u.test(s.slice(lead[0].length)) && s.includes(",");
};

/**
 * Candidate statements: a quotation (from the opening to the closing quote mark, plus the rest of
 * that sentence, so "..., explicou a executiva" stays with its quote) or a sentence with an attribution verb.
 */
export function statementItems(text: string, sentences: SentenceItem[], names: NameItem[]): StatementItem[] {
  const out: StatementItem[] = [];
  const used = new Set<number>();
  for (let i = 0; i < sentences.length; i++) {
    if (used.has(i)) continue;
    const s = sentences[i];
    let last = i;
    const open = s.text.search(OPEN_QUOTE);
    if (open >= 0) {
      // Follow the quotation until a sentence closes it (at most 8 sentences).
      const closesHere = (t: string, from: number) => CLOSE_QUOTE.test(t.slice(from));
      if (!closesHere(s.text, open + 1)) {
        for (let j = i + 1; j < Math.min(sentences.length, i + 8); j++) {
          last = j;
          if (closesHere(sentences[j].text, 0)) break;
        }
      }
    }
    const span = sentences.slice(i, last + 1);
    const joined = span.map((x) => x.text).join(" ");
    if (open < 0 && !hasAttribution(joined)) continue;
    if (open >= 0 && !hasAttribution(joined) && last === i && !CLOSE_QUOTE.test(s.text.slice(open + 1))) continue;
    for (let j = i; j <= last; j++) used.add(j);
    const start = span[0].start;
    const end = span[span.length - 1].end;
    const raw = text.slice(start, end);
    const inside = names.filter((p) => raw.includes(p.name)).map((p) => p.id);
    out.push({ id: `F${out.length + 1}`, text: raw, sentences: span.map((x) => x.id), start, end, names_in_text: inside, speaker_by_rule: speakerByRule(raw, names) });
  }
  return out;
}

const RECIPIENT = /(?:^|\s)(?:à|ao|aos|às|para a|para o|to)\s+$/iu;

/** Names of the list written in `window`, in order, longest first when two overlap. Names right after "à"/"ao" (the outlet spoken to) are skipped. */
function namesIn(window: string, names: NameItem[]): { name: NameItem; at: number }[] {
  const hits: { name: NameItem; at: number; end: number }[] = [];
  for (const p of [...names].sort((a, b) => b.name.length - a.name.length)) {
    const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const m of window.matchAll(new RegExp(`(?<![\\p{L}])${esc}(?![\\p{L}])`, "gu"))) {
      const at = m.index ?? 0;
      if (hits.some((h) => at < h.end && at + p.name.length > h.at)) continue;
      if (RECIPIENT.test(window.slice(0, at))) continue;
      hits.push({ name: p, at, end: at + p.name.length });
    }
  }
  return hits.sort((a, b) => a.at - b.at);
}

/** A description instead of a name ("o especialista da Avenue", "a executiva chinesa"): the model chooses. */
const DESCRIPTION = /^\s*(?:o|a|os|as|um|uma|the|an?)\s+\p{Ll}/u;

/** The speaker of a statement by fixed rules, or null (see StatementItem.speaker_by_rule). Text inside quotation marks is ignored. */
export function speakerByRule(raw: string, names: NameItem[]): string | null {
  const outside = raw.replace(/[“"«][^”"»″]*[”"»″]/g, (q) => " ".repeat(q.length));
  const clauseBefore = (at: number) => outside.slice(0, at).split(/[.;:]\s|[“”"]/).pop()!;
  const firstAfter = (from: number) => {
    const window = outside.slice(from, from + 90).split(/[,.;:(\n]/)[0];
    if (DESCRIPTION.test(window)) return null;
    return namesIn(window, names)[0]?.name.name ?? null;
  };
  // 1. "segundo X", "de acordo com X".
  for (const m of outside.matchAll(SOURCE_WORD)) {
    if (m[1].toLowerCase() === "segundo" && isOrdinalSegundo(outside, m.index ?? 0)) continue;
    const n = firstAfter((m.index ?? 0) + m[0].length);
    if (n) return n;
  }
  for (const m of outside.matchAll(SPEECH_VERB)) {
    const at = m.index ?? 0;
    const after = outside.slice(at + m[0].length);
    if (/^\s*(?:,\s*[^,]{0,40},\s*)?que\b|^\s*that\b/iu.test(after)) {
      // 2. "X avalia que", "a corretora Bitfinex avaliou que": the name before the verb, in the same clause.
      // Walk back over comma-separated parts: skip appositions ("diretor de Trading da Coins.xyz", "também"),
      // stop at the first part that holds the subject ("Pedro Meneguelli", "a corretora Bitfinex", "O executivo").
      const parts = clauseBefore(at).split(",");
      let found: string | null = null;
      for (let k = parts.length - 1; k >= 0; k--) {
        const part = parts[k];
        if (!part.trim()) continue;
        const hits = namesIn(part, names);
        if (/^\s*\p{Ll}/u.test(part) && !/^\s*(?:o|a|os|as|um|uma|the|an?)\s/iu.test(part)) continue; // apposition
        found = hits[0]?.name.name ?? null;
        break;
      }
      if (found) return found;
      continue;
    }
    // 3. After a quotation ("...", disse Hirsch) or a strong verb ("afirmou Bin Wan, COO").
    const afterQuote = /[”"»″]\s*,?\s*$/.test(raw.slice(0, at));
    if (afterQuote || STRONG_VERB.test(m[1])) {
      const n = firstAfter(at + m[0].length);
      if (n) return n;
    }
  }
  // 4. The sentence opens with the name ("Michel Bernardet, da área..., cita", "Para Luiz Roberto Peroba, ...").
  const lead = OPINION_LEAD.exec(outside)?.[0].length ?? /^\s*/.exec(outside)![0].length;
  const first = namesIn(outside.slice(lead, lead + 60), names)[0];
  const hasVerb = SPEECH_VERB.test(outside);
  SPEECH_VERB.lastIndex = 0;
  if (first && first.at === 0 && (hasVerb || OPINION_LEAD.test(outside))) return first.name.name;
  return null;
}

export function buildState(text: string): State {
  const sentences = sentenceItems(text);
  const names = nameItems(text, sentences);
  return { sentences, names, statements: statementItems(text, sentences, names) };
}
