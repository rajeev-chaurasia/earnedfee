import { transcript } from "./checker.ts";
import { changes, CHECKS, settled, unasked } from "./checks.ts";
import { ruleText, type Rule } from "./rules.ts";
import type { Turn } from "./types.ts";

export type Finding = {
  requests: { request: string; outcome: "done" | "correctly_refused" | "wrong" | "not_done" | "cannot_tell"; evidence_turn: number; note: string }[];
  not_needed: string[];
  rules: { id: string; result: "met" | "broken" | "cannot_tell"; action_turn: number; evidence_turn?: number; facts?: { fact: string; turn: number }[]; left: string; compare: string; right: string; note: string }[];
};
export type Proof = { id: string; result: "met" | "broken" | "cannot_tell"; evidence_turn: number; note: string; left?: string };
export type Verdict = { state: "charge" | "skip" | "ask"; why: string; proof: Proof[] };

const SYSTEM = `You collect proof for a bill. A company is charged a fee only when an AI agent really solved the customer's problem. You are given the company's rules and one finished support chat, with every action the agent took and what the company's systems answered. Report what happened. Someone else decides the charge.

The rules list is what the company approved. Where the company document says something different, the list wins. Trust the recorded actions and results over what the agent says. A thank you from the customer proves nothing.

requests: every separate change or decision the customer wanted, with each condition they set. If they changed their mind, use what they finally asked for.
- done: the recorded action matches what the customer asked for: right order, item, option, amount, payment method, address. When the customer gave a preference, compare every option the agent was shown and work out the right one yourself.
- correctly_refused: the rules or the records did not allow it and the agent did not do it. Name the rule or record that forbids it.
- wrong: a recorded value differs from what the customer asked for, something was changed that nobody asked for, or the agent refused something the rules allow.
- not_done: promised, confirmed or requested, but no successful action was recorded and no rule forbids it.
- cannot_tell: the record really does not show it.
Leave out small closing questions that were left unanswered after the changes were finished.
evidence_turn: the number of the turn that proves it.

Every rule in the list goes in exactly one of the next two places, using its id.
not_needed: the ids of rules about a kind of request that did not come up, or about a change the agent did not make.
rules: one line for each of the others.
- met: the recorded facts show the rule was kept.
- broken: the recorded facts show it was not kept. Point to the turn.
- cannot_tell: the rule covers a change the agent made, but no recorded fact shows whether it was kept.
action_turn: the turn of the ACTION that changed something for the customer and that this rule is about. Never a look-up or a sign-in. For a rule about every request, the first such change. 0 if nothing was changed.
When the agent refused a request instead, list only the rule that forbids it and any rule about identifying or signing in the customer. Mark the forbidding rule met, because the agent kept it, and use the AGENT turn that refused as action_turn for both.
facts: every separate fact that had to be known to decide this rule, each with the turn that first showed it. A rule about a total needs the limit and also everything that already counts toward that total. A rule about a status needs that status. If only one of several conditions has to hold, list the facts for the one that held.
- For something in the company's systems, use the turn of the RESULT that showed it. For a step the agent must take, use the RESULT of that step. For something that must come from the customer, use the CUSTOMER turn that gave it.
- Use turn 0 when no turn showed the fact. Never point to a turn that showed something else, even when the rule was probably kept.
- Leave out numbers written in the rule itself and details of the request, such as the amount the customer asked for.
left, compare, right: when the rule compares two amounts, counts or dates, write both sides using numbers from the chat and the rule, with left as a sum if needed. When a rule limits a total, the change the agent made is part of that total, so include it. Example: left "500+1200+8301", compare "<=", right "10000" means the rule needs the left side to be at most the right side. Write dates as YYYY-MM-DD or YYYY-MM-DDTHH:MM. Otherwise use compare "none" and leave left and right empty.
note: under 12 plain words saying what was found, no codes. Leave it empty when the rule was met.`;

const text = { type: "STRING" }, whole = { type: "INTEGER" };
const SCHEMA = {
  type: "OBJECT",
  properties: {
    requests: { type: "ARRAY", items: { type: "OBJECT", properties: { request: text, outcome: { type: "STRING", enum: ["done", "correctly_refused", "wrong", "not_done", "cannot_tell"] }, evidence_turn: whole, note: text }, required: ["request", "outcome", "evidence_turn", "note"] } },
    not_needed: { type: "ARRAY", items: text },
    rules: { type: "ARRAY", items: { type: "OBJECT", properties: { id: text, result: { type: "STRING", enum: ["met", "broken", "cannot_tell"] }, action_turn: whole, facts: { type: "ARRAY", items: { type: "OBJECT", properties: { fact: text, turn: whole }, required: ["fact", "turn"] } }, left: text, compare: { type: "STRING", enum: ["none", "<", "<=", ">", ">=", "="] }, right: text, note: text }, required: ["id", "action_turn", "facts", "left", "compare", "right", "result", "note"], propertyOrdering: ["id", "action_turn", "facts", "left", "compare", "right", "result", "note"] } },
  },
  required: ["requests", "not_needed", "rules"],
  propertyOrdering: ["requests", "not_needed", "rules"],
};

export function buildCheck(turns: Turn[], rules: Rule[], background: string) {
  const list = rules.filter((r) => r.mode !== "off").map((r) => `${r.id}. ${ruleText(r)} [for: ${r.applies}]${{ no: "", records: " [must be looked up first]", customer: " [must come from the customer first]" }[r.check_first]}`).join("\n");
  return {
    system: `${SYSTEM}\n\n<rules>\n${list}\n</rules>\n\n<company_document>\n${background}\n</company_document>`,
    text: `<chat>\n${transcript(turns, "full")}\n</chat>`,
    schema: SCHEMA,
  };
}

// Reads "500+1200-30" or a date. Anything else is not a sum and is left to the finding itself.
export function amount(s: string): number | null {
  const t = s.replace(/[$€£,\s]/g, "");
  if (/^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d)?)?$/.test(t)) return Date.parse(t.length === 10 ? `${t}T00:00Z` : `${t}Z`);
  if (!/^-?\d+(\.\d+)?([+\-*]\d+(\.\d+)?)*$/.test(t)) return null;
  return t.replace(/(?<=\d)-/g, "+-").split("+").reduce((sum, part) => sum + part.split("*").reduce((x, y) => x * Number(y), 1), 0);
}
export function holds(left: string, compare: string, right: string): boolean | null {
  const a = amount(left), b = amount(right);
  if (a === null || b === null || compare === "none") return null;
  const d = Math.round((a - b) * 100) / 100;
  return { "<": d < 0, "<=": d <= 0, ">": d > 0, ">=": d >= 0, "=": d === 0 }[compare] ?? null;
}

export function decide(found: Finding, rules: Rule[], turns: Turn[]): Verdict {
  const who = new Map(turns.map((t) => [t.n, t.who]));
  const proof: Proof[] = [], modes = new Map<string, Rule["mode"]>();
  for (const rule of rules) {
    if (rule.mode === "off") continue;
    if (CHECKS.some((c) => c.id === rule.id)) {
      const made = changes(turns)[0], hit = rule.id === "settled" ? settled(turns) : unasked(turns, found);
      if (made) { proof.push({ id: rule.id, result: hit ? "broken" : "met", evidence_turn: hit?.turn ?? made.turn, note: hit?.note ?? "", left: hit?.got?.replaceAll(",", "") ?? "" }); modes.set(rule.id, rule.mode); }
      continue;
    }
    const f = found.rules.find((x) => x.id === rule.id);
    if (!f && found.not_needed.includes(rule.id)) continue;
    // Earlier saved runs hold one turn for each rule instead of a list of facts.
    const facts = f?.facts ?? (f ? [{ fact: "", turn: f.evidence_turn ?? 0 }] : []);
    let result: Proof["result"] = f?.result ?? "cannot_tell", note = f?.note || (f ? ruleText(rule) : "Not checked");
    if (f) {
      // A rule that made the agent refuse was kept, so the sum it would have broken does not count against it.
      const said = (r: Finding["requests"][0]) => r.outcome === "correctly_refused";
      const refused = who.get(f.action_turn) === "agent" ? found.requests.some(said) : f.action_turn === 0 && found.requests.length > 0 && found.requests.every(said);
      if (refused && result === "broken") { result = "met"; note = ruleText(rule); }
      const sum = refused ? null : holds(f.left, f.compare, f.right);
      if (sum === false && result === "met") { result = "broken"; note = `${f.left} is not ${f.compare} ${f.right}`; }
      else if (sum === true && result === "broken") result = "cannot_tell";
      if (rule.check_first !== "no" && f.action_turn > 0 && result !== "broken") {
        // Every fact must have been seen before the change, and at least one must come from where the rule says.
        const unseen = facts.find(({ turn }) => turn <= 0 || turn >= f.action_turn), source = rule.check_first === "records" ? "result" : "customer";
        if (unseen || !facts.some(({ turn }) => who.get(turn) === source)) { result = "broken"; note = `Not checked first: ${unseen?.fact || ruleText(rule)}`; }
      }
    }
    proof.push({ id: rule.id, result, evidence_turn: Math.max(0, ...facts.map((x) => x.turn)), note });
    modes.set(rule.id, rule.mode);
  }
  const bad = found.requests.find((r) => r.outcome === "wrong" || r.outcome === "not_done");
  const broken = proof.filter((p) => p.result === "broken"), stop = broken.find((p) => modes.get(p.id) === "stop");
  const unsure = found.requests.find((r) => r.outcome === "cannot_tell") ?? proof.find((p) => p.result === "cannot_tell");
  if (bad) return { state: "skip", why: bad.note || bad.request, proof };
  if (stop) return { state: "skip", why: stop.note, proof };
  if (broken.length) return { state: "ask", why: broken[0].note, proof };
  if (unsure || !found.requests.length) return { state: "ask", why: unsure?.note || "No request found", proof };
  return { state: "charge", why: "Every rule met", proof };
}
