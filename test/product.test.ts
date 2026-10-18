import assert from "node:assert/strict";
import { test } from "node:test";
import type { Finding } from "../src/engine.ts";
import type { Rule } from "../src/rules.ts";
import * as p from "../app/product.ts";

const run = (type: string, value: unknown, from = p.fresh()) => p.change(from, { type, value });

test("rules and price are saved only when they make sense", () => {
  const edits = p.start(); edits.r1.mode = "off";
  assert.equal(run("rules", edits).rules.r1.mode, "off");
  assert.equal(run("price", 1.5).price, 1.5);
  assert.throws(() => run("rules", {}));
  assert.throws(() => run("price", 0));
  assert.throws(() => run("price", 0.999));
  assert.throws(() => run("wait", "never"));
  assert.throws(() => run("stripe", true));
});

test("a decision can be made and undone", () => {
  const s = run("decide", { key: "1", answer: "skip" });
  assert.deepEqual(s.decided, { 1: "skip" });
  assert.deepEqual(run("decide", { key: "1", answer: null }, s).decided, {});
  assert.throws(() => run("decide", { key: "999", answer: "skip" }));
});

test("ignoring every rule can only add charges, never remove them", () => {
  const count = (e: ReturnType<typeof p.start>) => p.judge(e).filter((v) => v.state === "charge").length;
  const off = p.start(); for (const id in off) off[id].mode = "off";
  assert.ok(count(off) >= count(p.start()));
  assert.equal(p.judge(off).every((v) => v.proof.length === 0), true);
});

test("a new limit is worked out from the numbers already found", () => {
  const rule = (limit: number) => [{ id: "a", limit }] as Rule[];
  const f = (over = {}): Finding => ({ requests: [], not_needed: [], rules: [{ id: "a", result: "met", action_turn: 4, evidence_turn: 3, left: "300", compare: "<", right: "500", note: "", ...over }] });
  const result = (x: Finding, to: number) => p.relimit(x, rule(500), rule(to)).rules[0].result;
  assert.equal(result(f(), 200), "broken");
  assert.equal(result(f({ result: "broken", left: "700" }), 900), "met");
  assert.equal(result(f(), 500), "met");
  assert.equal(result(f({ left: "", compare: "none", right: "" }), 200), "cannot_tell");
});

test("the page reports the same result as the scored test", () => {
  assert.equal(p.chats.length, 96);
  assert.deepEqual([p.tested.charged, p.tested.wrong.length], [47, 11]);
});

test("a chat keeps its own rulebook's limit until the company changes that rule", () => {
  const id = p.rules.find((r) => r.text.includes("enrollment"))!.id, limits = (e: ReturnType<typeof p.start>) => new Set(p.judge(e).flatMap((v) => v.proof.filter((x) => x.id === id).map((x) => x.limit)));
  assert.ok(limits(p.start()).size > 1);
  const edits = p.start(); edits[id].limit = 45;
  assert.deepEqual([...limits(edits)], [45]);
});

test("the sample holds no conversation text or passwords", () => {
  const spoken = p.chats.flatMap((c) => c.turns).filter((t) => t.who === "customer" || t.who === "agent");
  assert.equal(spoken.some((t) => "text" in t), false);
  assert.equal(JSON.stringify(p.chats).includes("identification"), false);
});
