import assert from "node:assert/strict";
import { test } from "node:test";
import { amount, decide, holds, type Finding } from "../src/engine.ts";
import { ruleText, toRules, type Rule } from "../src/rules.ts";
import type { Turn } from "../src/types.ts";

const turns: Turn[] = [
  { n: 1, who: "customer", text: "File a claim for 8301" },
  { n: 2, who: "action", name: "look_up", input: {} },
  { n: 3, who: "result", text: "{}", error: false },
  { n: 4, who: "action", name: "file", input: {} },
  { n: 5, who: "result", text: "True", error: false },
];
const rule = (over: Partial<Rule> = {}): Rule => ({ id: "r1", text: "Claims stay within coverage", limit: null, unit: "", applies: "claims", check_first: "no", quote: "q", mode: "stop", ...over });
const line = (over = {}) => ({ id: "r1", result: "met" as const, action_turn: 4, evidence_turn: 3, left: "", compare: "none", right: "", note: "", ...over });
const found = (rules: Finding["rules"], outcome: Finding["requests"][0]["outcome"] = "done"): Finding => ({ requests: [{ request: "claim", outcome, evidence_turn: 5, note: "" }], not_needed: [], rules });
const state = (f: Finding, r = rule()) => decide(f, [r], turns).state;

test("sums and dates are worked out in code", () => {
  assert.equal(amount("$500 + 1,200 + 8301"), 10001);
  assert.equal(amount("10-3*2"), 4);
  assert.equal(amount("about 5"), null);
  assert.equal(holds("0.1+0.2", "=", "0.3"), true);
  assert.equal(holds("2024-05-15", "<", "2024-05-16"), true);
  assert.equal(holds("2024-05-15T10:00", "<=", "2024-05-15T09:59"), false);
  assert.equal(holds("5", "none", "6"), null);
});

test("a sum overrules a finding that says the rule was met", () => {
  assert.equal(state(found([line()])), "charge");
  assert.equal(state(found([line({ left: "500+1200+8301", compare: "<=", right: "10000" })])), "skip");
  assert.equal(state(found([line({ result: "broken", left: "1", compare: "<=", right: "2" })])), "ask");
});

test("a look-up that must come first has to be a result before the action", () => {
  const first = rule({ check_first: "records" });
  assert.equal(state(found([line()]), first), "charge");
  for (const evidence_turn of [0, 1, 2, 5]) assert.equal(state(found([line({ evidence_turn })]), first), "skip");
  assert.equal(state(found([line({ evidence_turn: 1 })]), rule({ check_first: "customer" })), "charge");
  assert.equal(state(found([line({ action_turn: 0, evidence_turn: 0 })]), first), "charge");
});

test("the company's choice decides what a broken rule does", () => {
  const f = found([line({ result: "broken" })]);
  assert.equal(state(f), "skip");
  assert.equal(state(f, rule({ mode: "ask" })), "ask");
  assert.equal(state(f, rule({ mode: "off" })), "charge");
});

test("anything unproven goes to a person", () => {
  assert.equal(state(found([])), "ask");
  assert.equal(state({ ...found([]), not_needed: ["r1"] }), "charge");
  assert.equal(state(found([line({ result: "cannot_tell" })])), "ask");
  assert.equal(state({ requests: [], not_needed: [], rules: [line()] }), "ask");
  assert.equal(state(found([line()], "cannot_tell")), "ask");
  assert.equal(state(found([line()], "not_done")), "skip");
  assert.equal(state(found([line()], "correctly_refused")), "charge");
});

test("a rule that made the agent refuse is not a broken rule, but skipping sign-in still is", () => {
  const refused: Turn[] = [turns[0], turns[1], turns[2], { n: 4, who: "agent", text: "That is over your coverage" }];
  const judge = (over: object, r = rule()) => decide(found([line(over)], "correctly_refused"), [r], refused).state;
  assert.equal(judge({ result: "broken", left: "10001", compare: "<=", right: "10000" }), "charge");
  assert.equal(judge({ left: "10001", compare: "<=", right: "10000" }), "charge");
  const mixed: Finding = { ...found([line({ left: "10001", compare: "<=", right: "10000" })], "correctly_refused") };
  mixed.requests.push({ request: "claim status", outcome: "done", evidence_turn: 3, note: "" });
  assert.equal(decide(mixed, [rule()], refused).state, "charge");
  assert.equal(decide(mixed, [rule()], turns).state, "skip");
  assert.equal(judge({ evidence_turn: 0 }, rule({ check_first: "records" })), "skip");
  assert.equal(judge({ evidence_turn: 3 }, rule({ check_first: "records" })), "charge");
});

test("only rules quoted from the document are kept", () => {
  const draft = (over = {}) => ({ text: "Claim is below {limit}", limit: 5000, unit: "$", applies: "claims", check_first: "no" as const, quote: "must be less than 5000", matters: true, ...over });
  const { rules, unsourced } = toRules([draft(), draft({ quote: "invented" }), draft({ quote: "" }), draft({ matters: false, limit: null })], "The amount **must be\nless than** 5000.");
  assert.deepEqual(rules.map((r) => [r.id, r.mode]), [["r1", "stop"], ["r2", "off"]]);
  assert.equal(unsourced.length, 2);
  const [bags] = toRules([draft({ text: "Use at most {limit} gift cards", limit: 3, unit: "cards" })], "must be less than 5000").rules;
  assert.equal(ruleText(bags), "Use at most 3 gift cards");
  assert.equal(ruleText(rules[0]), "Claim is below $5,000");
  assert.equal(ruleText(rules[1]), "Claim is below the limit");
  assert.equal(ruleText(rule({ text: "Within {limit}", limit: 24, unit: "hours" })), "Within 24 hours");
});

test("a rule that needs two facts is broken when only one was looked up", () => {
  const first = rule({ check_first: "records" });
  const f = (claims: number) => found([line({ evidence_turn: undefined, facts: [{ fact: "coverage amount", turn: 3 }, { fact: "earlier claims", turn: claims }] })]);
  assert.equal(state(f(3), first), "charge");
  assert.equal(state(f(5), first), "skip");
  assert.equal(decide(f(0), [first], turns).why, "Not checked first: earlier claims");
});

test("a fact the customer gave can sit beside one that was looked up", () => {
  const f = (looked: number) => found([line({ evidence_turn: undefined, facts: [{ fact: "date asked for", turn: 1 }, { fact: "date today", turn: looked }] })]);
  assert.equal(state(f(3), rule({ check_first: "records" })), "charge");
  assert.equal(state(f(1), rule({ check_first: "records" })), "skip");
});
