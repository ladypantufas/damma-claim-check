import { test } from "node:test";
import assert from "node:assert/strict";
import { journalisticBlock, routeTopicBlock } from "../src/lib/journalistic/block";

test("router: market claims or tokens go to news, else journalistic", () => {
  assert.equal(routeTopicBlock(2, 0), "news");
  assert.equal(routeTopicBlock(0, 1), "news");
  assert.equal(routeTopicBlock(0, 0), "journalistic");
});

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
