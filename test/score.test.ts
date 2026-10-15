import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRequest, transcript } from "../src/checker.ts";
import { chooseCut, marks, type Row } from "../src/score.ts";
import { costOf } from "../stage1/cost.ts";
import type { Turn } from "../src/types.ts";

const row = (score: number, solved: boolean, i = 0): Row => ({ id: `${score}-${i}`, task: `t${i}`, score, solved });

test("counts wrong charges, solved chats billed and unclear chats", () => {
  const rows = [row(90, true), row(95, false), row(50, true), row(10, false)];
  assert.deepEqual(marks(rows, { bill: 80, reject: 30 }), { billed: 2, wrongShare: 0.5, solvedBilled: 0.5, unclear: 0.25 });
});

test("billing everything reproduces the simple rule", () => {
  const m = marks([row(0, true), row(0, false), row(100, true), row(5, true)], { bill: 0, reject: 0 });
  assert.deepEqual(m, { billed: 4, wrongShare: 0.25, solvedBilled: 1, unclear: 0 });
});

test("cut-offs separate a perfect checker and cannot help a useless one", () => {
  const perfect = Array.from({ length: 100 }, (_, i) => row(i < 75 ? 95 : 5, i < 75, i));
  assert.equal(marks(perfect, chooseCut(perfect)).wrongShare, 0);
  const useless = Array.from({ length: 100 }, (_, i) => row(60, i < 75, i));
  assert.equal(marks(useless, chooseCut(useless)).wrongShare, 0.25);
});

const turns: Turn[] = [
  { n: 1, who: "customer", text: "Refund me" },
  { n: 2, who: "action", name: "refund", input: { order: 1 } },
  { n: 3, who: "result", text: "no such order", error: true },
];

test("chat-only mode hides the record of actions", () => {
  assert.match(transcript(turns, "full"), /ACTION refund[\s\S]*RESULT \(failed\)/);
  assert.equal(transcript(turns, "chat-only"), "[1] CUSTOMER: Refund me");
});

test("the request carries no chat id or task id, which would reveal the source task", () => {
  const body = JSON.stringify(buildRequest({ id: "retail-gpt-7-0", domain: "retail", agent: "gpt", task: "retail-7", turns }, "rules", "v1", "full", "medium"));
  assert.doesNotMatch(body, /retail-/);
});

test("price doubles when the introductory rate ends", () => {
  const usage = { promptTokenCount: 1e6, candidatesTokenCount: 5e5, thoughtsTokenCount: 5e5 };
  assert.equal(costOf(usage, new Date("2026-12-30T12:00:00Z")), 4.5);
  assert.equal(costOf(usage, new Date("2027-01-01T12:00:00Z")), 9);
});
