// Golden cases (casos-ouro): fixed expectations on a report, checked after every change.
// An expectation points to a field of the report and says what must or must not be there,
// so it does not depend on the exact wording a language model writes.
//
// Path syntax: dots between fields; "[]" walks every item of a list; a filter keeps items:
//   [?field='text']  field equals text      [?field~'regex']  field matches regex (case-insensitive)
// Example: steps.step3_sources_and_authors.sources[?ref~'1\.303'].ref

export interface Expectation {
  covers: string;
  path?: string;
  rule?: "same_speaker_same_interested_flag";
  speakers?: string[];
  must_contain?: string;
  must_not_contain?: string;
  equals?: unknown;
  not_equals?: unknown;
  min?: number;
  max?: number;
  count?: number;
  min_count?: number;
  must_exist?: boolean;
}

export interface ExpectationResult {
  covers: string;
  path: string;
  pass: boolean;
  detail: string;
}

const TOKEN = /([^.[\]]+)|\[\]|\[\?([A-Za-z0-9_]+)(=|~)'((?:[^'\\]|\\.)*)'\]/g;

/** All values found at `path` (lists are walked by "[]" and filters). */
export function select(root: unknown, path: string): unknown[] {
  let cur: unknown[] = [root];
  for (const m of path.matchAll(TOKEN)) {
    const [, field, fName, op, fValue] = m;
    const next: unknown[] = [];
    for (const v of cur) {
      if (field !== undefined) {
        if (v && typeof v === "object" && !Array.isArray(v) && field in (v as object)) next.push((v as Record<string, unknown>)[field]);
      } else if (fName === undefined) {
        if (Array.isArray(v)) next.push(...v);
      } else {
        const list = Array.isArray(v) ? v : [v];
        const want = fValue.replace(/\\(.)/g, "$1");
        for (const item of list) {
          const x = (item as Record<string, unknown> | null)?.[fName];
          if (x === undefined || x === null) continue;
          if (op === "=" ? String(x) === want : new RegExp(fValue, "i").test(String(x))) next.push(item);
        }
      }
    }
    cur = next;
  }
  return cur;
}

const show = (x: unknown) => {
  const s = JSON.stringify(x);
  return s === undefined ? "undefined" : s.length > 120 ? s.slice(0, 117) + "..." : s;
};
const asText = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x) ?? "");

export function evaluate(report: unknown, e: Expectation): ExpectationResult {
  const path = e.path ?? e.rule ?? "";
  const done = (pass: boolean, detail: string): ExpectationResult => ({ covers: e.covers, path, pass, detail });

  if (e.rule === "same_speaker_same_interested_flag") {
    const attributed = select(report, "steps.step3_sources_and_authors.people_and_organizations_quoted.attributed[]") as { speaker: string; interested_source: boolean }[];
    const flags = new Set(attributed.filter((a) => (e.speakers ?? []).includes(a.speaker)).map((a) => a.interested_source));
    return done(flags.size <= 1, flags.size <= 1 ? "same flag for every mention" : `different flags for ${e.speakers?.join(" / ")}`);
  }

  const values = select(report, path);
  if (e.must_exist !== undefined) {
    const ok = (values.length > 0) === e.must_exist;
    return done(ok, `${values.length} value(s) found`);
  }
  if (e.must_contain !== undefined) {
    const hit = values.some((v) => asText(v).toLowerCase().includes(e.must_contain!.toLowerCase()));
    return done(hit, hit ? "found" : `"${e.must_contain}" not found in ${values.length} value(s)`);
  }
  if (e.must_not_contain !== undefined) {
    const hits = values.filter((v) => asText(v).toLowerCase().includes(e.must_not_contain!.toLowerCase()));
    return done(hits.length === 0, hits.length ? `found in: ${show(hits[0])}` : `absent from ${values.length} value(s)`);
  }
  if (e.count !== undefined || e.min_count !== undefined) {
    const n = values.length === 1 && Array.isArray(values[0]) ? (values[0] as unknown[]).length : values.length;
    const ok = e.count !== undefined ? n === e.count : n >= e.min_count!;
    return done(ok, `${n} item(s)`);
  }
  if (e.min !== undefined || e.max !== undefined) {
    const n = Number(values[0]);
    const ok = values.length > 0 && (e.min === undefined || n >= e.min) && (e.max === undefined || n <= e.max);
    return done(ok, values.length ? `value ${n}` : "no value");
  }
  if ("equals" in e) {
    const ok = values.length > 0 && values.every((v) => JSON.stringify(v) === JSON.stringify(e.equals));
    return done(ok, values.length ? `value(s) ${show(values)}` : "no value");
  }
  if ("not_equals" in e) {
    const ok = values.length > 0 && values.every((v) => JSON.stringify(v) !== JSON.stringify(e.not_equals));
    return done(ok, values.length ? `value(s) ${show(values)}` : "no value");
  }
  return done(false, "expectation has no check");
}
