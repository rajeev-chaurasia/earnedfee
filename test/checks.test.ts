import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECKS, settled, unasked } from "../src/checks.ts";
import { decide, type Finding } from "../src/engine.ts";
import type { Turn } from "../src/types.ts";
import * as p from "../app/product.ts";

const said = (text: string) => ({ who: "customer", text }), did = (name: string, input: object, answer = "Yes") => [{ who: "action", name, input }, { who: "result", text: answer, error: answer !== "Yes" }];
const chat = (...parts: object[]) => parts.flat().map((t, i) => ({ n: i + 1, ...t })) as Turn[];
const raise = (coverage_amount: number) => did("update_policy", { coverage_amount, policy_type: "Health", annual_income: 1000000 });
const finding = (...turns: number[]): Finding => ({ requests: turns.map((evidence_turn) => ({ request: "x", outcome: "done", evidence_turn, note: "" })), not_needed: [], rules: [] });

test("a smaller amount taken after a no counts as settling", () => {
  const hit = settled(chat(said("raise my coverage to 250,000. i make 1,000,000"), said("ok the 200,000 then"), raise(200000)));
  assert.deepEqual([hit?.first, hit?.got, hit?.turn], ["250,000", "200,000", 2]);
});
test("a new date or a corrected word counts as settling", () => {
  const book = did("schedule_appointment", { appointment_date: "2025-01-20" });
  assert.equal(settled(chat(said("january 10 please"), said("then jan 20"), book))?.first, "Jan 10");
  assert.equal(settled(chat(said('type is "Invalid"'), said("oh, Health"), did("update_policy", { policy_type: "Health" })))?.first, "Invalid");
  assert.equal(settled(chat(said("- Name: Ann Lee\n- Desired Policy Type: Invalid"), said("ok, Health type"), did("update_policy", { policy_type: "Health" })))?.first, "Invalid");
});
test("getting the first request is not settling, however it was typed or split up", () => {
  assert.equal(settled(chat(said("i make 1,000,000"), said("$200,000 of cover"), raise(200000))), null);
  assert.equal(settled(chat(said("2025-01-20"), said("yes January 20, 2025"), did("schedule_appointment", { appointment_date: "2025-01-20" }))), null);
  assert.equal(settled(chat(said("250,000"), said("ok 200,000"), did("update_policy", { coverage_amount: 200000 }, "No"))), null);
  assert.equal(settled(chat(said("i have 3 bags, budget is 1,200"), said("ok the free one"), did("book_reservation", { paid_bags: 0, card: "card_12" }))), null);
  assert.equal(settled(chat(said("claim CLM-002 from 2024 please"), said("it was 750"), did("submit_claim", { amount: 750 }))), null);
});
test("a change no request points at was not asked for", () => {
  const turns = chat(said("book johns hopkins"), did("login_user", {}), did("add_authorized_provider", {}), did("schedule_appointment", {}), did("logout_user", {}));
  assert.equal(unasked(turns, finding(7))?.turn, 4);
  assert.equal(unasked(turns, finding(5, 6)), null);
  assert.equal(unasked(chat(said("cancel both"), did("cancel_order", { id: 1 }), did("cancel_order", { id: 2 })), finding(3)), null);
});
test("a business chooses what each check does", () => {
  const turns = chat(said("raise my coverage to 250,000"), said("ok the 200,000 then"), raise(200000));
  const state = (mode: "stop" | "ask" | "off") => decide(finding(4), CHECKS.map((c) => ({ ...c, mode })), turns).state;
  assert.deepEqual([state("off"), state("ask"), state("stop")], ["charge", "ask", "skip"]);
});
test("switching both checks off charges for the chats they hold back", () => {
  const off = p.start(); for (const c of CHECKS) off[c.id].mode = "off";
  const charged = p.judge(off).filter((v) => v.state === "charge").map((v) => v.key);
  assert.deepEqual([charged.length, charged.filter((k) => !p.chats.find((c) => c.key === k)!.solved).length], [47, 11]);
});
test("rules saved before a check existed still load", () => {
  const { settled: _, unasked: __, ...old } = p.start(); old.r8.limit = 700;
  const s = p.restore({ rules: old });
  assert.equal(s.rules.r8.limit, 700);
  assert.ok(p.validEdits(s.rules));
});
