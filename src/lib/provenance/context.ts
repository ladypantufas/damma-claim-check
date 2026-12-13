// Step 2 flag "possibly out of context", in its own small model call so the
// claim extraction prompt is not touched. The text is split into numbered
// sentences here; the model only answers sentence numbers, so it cannot
// invent or misquote text. Runs only for texts with 3+ sentences.
// Model: Groq openai/gpt-oss-20b (free plan, separate limits from the extraction model).

import { isDailyQuota, reasoningFields } from "../claims/groq";
import { cacheGet, cacheKey, cacheSet } from "../claims/cache";

export interface OutOfContextResult {
  status: "checked" | "not_checked";
  detail: string;
  flags: { quote: string; reason: "possibly_out_of_context" }[];
  model: string | null;
}

const URL = "https://api.groq.com/openai/v1/chat/completions";
const MIN_SENTENCES = 3;
const CONTEXT_FALLBACK_MODEL = "openai/gpt-oss-120b";
export const contextModel = () => process.env.GROQ_CONTEXT_MODEL?.trim() || "openai/gpt-oss-20b";

export const splitSentences = (t: string) =>
  t
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

export function buildContextPrompt(sentences: string[]): string {
  return `Below are the numbered sentences of one post or article. Find sentences that are about a completely
different subject from the rest, as if pasted in from another text (for example a recipe, sports or
personal life inside a crypto market post). Opinions, predictions, jokes or calls to action about the
same subject are NOT out of context. Most texts have none.
Answer only with JSON: {"out_of_context": [sentence numbers]}.

${sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
}

/** Keep only valid, distinct sentence numbers; never flag more than half of the text. */
export function readAnswer(raw: unknown, sentences: string[]): number[] {
  const list = (raw as { out_of_context?: unknown })?.out_of_context;
  if (!Array.isArray(list)) return [];
  const ids = [...new Set(list.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= sentences.length))];
  return ids.length * 2 > sentences.length ? [] : ids.sort((a, b) => a - b);
}

export async function checkOutOfContext(text: string): Promise<OutOfContextResult> {
  const sentences = splitSentences(text);
  const model = contextModel();
  if (sentences.length < MIN_SENTENCES) {
    return { status: "not_checked", detail: `Text has fewer than ${MIN_SENTENCES} sentences.`, flags: [], model: null };
  }
  const key = cacheKey({ model, promptVersion: "ctx-" + buildContextPrompt([]).length, text });
  const cached = await cacheGet<OutOfContextResult>(key);
  if (cached) return cached;

  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.GROQ_API_KEY) headers.authorization = `Bearer ${process.env.GROQ_API_KEY}`;
  // Up to 3 tries: the same model twice, then the extraction model as a fallback
  // (a real article got HTTP 400 from gpt-oss-20b on 12/12/2026). Approved by the team 12/12/2026.
  const tries = [model, model, CONTEXT_FALLBACK_MODEL];
  let last = "";
  const outOfQuota = new Set<string>();
  for (const m of tries) {
    if (outOfQuota.has(m)) continue;
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model: m,
          temperature: 0,
          ...reasoningFields(m),
          messages: [{ role: "user", content: buildContextPrompt(sentences) }],
          response_format: { type: "json_object" },
        }),
      });
      if (!res.ok) {
        last = `Model returned HTTP ${res.status}.`;
        if (res.status === 429 && isDailyQuota(await res.text().catch(() => ""))) {
          // Daily quota: the same model will not answer today; only the fallback model (own quota) is worth a try.
          last = `Model ${m} daily quota reached.`;
          outOfQuota.add(m);
          continue;
        }
        if (res.status === 429) await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get("retry-after")) * 1000 || 10_000, 30_000)));
        continue;
      }
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const ids = readAnswer(JSON.parse(body.choices?.[0]?.message?.content ?? "{}"), sentences);
      const result: OutOfContextResult = {
        status: "checked",
        detail: ids.length ? `${ids.length} of ${sentences.length} sentences may be from another context.` : `No sentence out of context among ${sentences.length}.`,
        flags: ids.map((i) => ({ quote: sentences[i - 1], reason: "possibly_out_of_context" })),
        model: `groq:${m}`,
      };
      await cacheSet(key, result);
      return result;
    } catch (e) {
      last = `Model call failed (${(e as Error).name}).`;
    }
  }
  return { status: "not_checked", detail: `${last} Tried ${tries.length} times.`, flags: [], model };
}
