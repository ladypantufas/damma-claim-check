import { test } from "node:test";
import assert from "node:assert/strict";
import { journalisticBlock } from "../src/lib/journalistic/block";

test("journalistic block: source from attributed speaker, else null; max 5; never a verdict", () => {
  const facts = Array.from({ length: 6 }, (_, i) => ({ quote: `Fact ${i}`, kind: "event" as never }));
  const attributed = [{ quote: "Fact 0", speaker: "Ana Souza", role: "CEO of X", interested_source: true }] as never[];
  const b = journalisticBlock(facts as never, attributed, []);
  assert.equal(b.facts.length, 5);
  assert.equal(b.facts[0].source_in_text, "Ana Souza (CEO of X), interested source");
  assert.equal(b.facts[1].source_in_text, null);
  assert.ok(b.facts.every((f) => f.check === "not_checked"));
  assert.deepEqual(b.not_run.map((n) => n.rule), ["CF2", "CF3", "CF4"]);
});

test("journalistic block: attribution written in the sentence is pointed to", () => {
  const b = journalisticBlock([{ quote: "Sales fell 10%, the company said in its 10-Q", kind: "number" } as never], [], []);
  assert.match(b.facts[0].source_in_text ?? "", /^attributed in the sentence \("said in its 10-Q"\)$/);
});

import { defaultBlocks, planBlocks } from "../src/lib/report/blocks";
test("blocks plan: journalistic always; news with market data; reputational with outlet or author; env default", () => {
  const p = planBlocks({}, { marketClaims: 0, tokens: 0, outlet: "x.com", author: null });
  assert.deepEqual([p.journalistic.run, p.news.run, p.reputational.run], [true, false, true]);
  assert.equal(planBlocks({}, { marketClaims: 0, tokens: 1, outlet: null, author: null }).news.run, true);
  assert.deepEqual(defaultBlocks("news, journalistic"), { news: true, br_market: false, journalistic: true, reputational: false });
  assert.deepEqual(defaultBlocks(""), {});
});
