import { amount, decide, holds, type Finding, type Proof } from "../src/engine.ts";
import type { Mode, Rule } from "../src/rules.ts";
import type { Turn } from "../src/types.ts";
import sample from "./sample.json" with { type: "json" };

export type Edits = Record<string, { mode: Mode; limit: number | null }>;
export type State = { rules: Edits; price: number; wait: string; decided: Record<string, "charge" | "skip">; flagged: string[] };

// Each chat keeps the limits of the rulebook it was handled under. "of" is the company's rule it is a version of.
type Version = Pick<Rule, "id" | "limit" | "check_first" | "mode"> & { of: string; quote?: string };
type Sample = { source: Record<string, string>; rules: Rule[]; chats: { key: string; customer: string; agent: string; checked_at: string; solved: boolean; turns: Turn[]; found: Finding; rules: Version[] }[] };
export const { source, rules, chats }: Sample = sample as any;

// Chats handled under another version of a rule, counted so the page can say so.
export const varied = Object.fromEntries(rules.map((r) => [r.id, chats.filter((c) => c.rules.some((v) => v.of === r.id && v.limit !== r.limit)).length]));

export const WAITS = ["1 hour", "24 hours", "72 hours"];
export const start = (): Edits => Object.fromEntries(rules.map((r) => [r.id, { mode: r.mode, limit: r.limit }]));
export const fresh = (): State => ({ rules: start(), price: 0.99, wait: "24 hours", decided: {}, flagged: [] });

export function validEdits(e: any): e is Edits {
  return e && Object.keys(e).length === rules.length && rules.every((r) => e[r.id] && ["stop", "ask", "off"].includes(e[r.id].mode)
    && (r.limit === null ? e[r.id].limit === null : Number.isInteger(e[r.id].limit) && e[r.id].limit > 0 && e[r.id].limit < 1e9));
}

// A changed limit is worked out again from the numbers already found. Without numbers the chat needs a person.
export function relimit(f: Finding, was: Rule[], now: Rule[]): Finding {
  return { ...f, rules: f.rules.map((line) => {
    const old = was.find((r) => r.id === line.id)?.limit, next = now.find((r) => r.id === line.id)?.limit;
    if (old == null || next == null || old === next) return line;
    if (amount(line.right) !== old) return { ...line, result: "cannot_tell" as const, note: "The limit changed, so this needs a person" };
    const right = String(next), ok = holds(line.left, line.compare, right);
    return ok === null ? { ...line, result: "cannot_tell" as const } : { ...line, right, result: ok ? "met" as const : "broken" as const, note: "" };
  }) };
}

const WORST = ["met", "cannot_tell", "broken"];
export function judge(edits: Edits) {
  return chats.map((c) => {
    const was = c.rules.map((v) => ({ ...rules.find((r) => r.id === v.of)!, ...v }));
    // Only what the company changed replaces what the chat's own rulebook said.
    const now = was.map((v) => { const set = rules.find((r) => r.id === v.of)!, e = edits[v.of]; return { ...v, mode: e.mode === set.mode ? v.mode : e.mode, limit: e.limit === set.limit ? v.limit : e.limit }; });
    const { state, why, proof } = decide(relimit(c.found, was, now), now, c.turns), lines = relimit(c.found, was, now).rules, shown = new Map<string, Proof & { limit: number | null; quote: string; left: string; action: number }>();
    // One rule can cover several changes in a chat. It is shown once, with its worst result.
    for (const p of proof) {
      const { of, limit, quote } = now.find((v) => v.id === p.id)!, line = lines.find((l) => l.id === p.id), seen = shown.get(of);
      if (!seen || WORST.indexOf(p.result) > WORST.indexOf(seen.result)) shown.set(of, { ...p, id: of, limit, quote, left: line?.left ?? "", action: line?.action_turn ?? 0 });
    }
    return { key: c.key, state, why, proof: [...shown.values()] };
  });
}

// How the checker did on these chats before anyone changed a rule, against the answers that came with them.
const first = judge(start()).map((v, i) => ({ key: v.key, charged: v.state === "charge", solved: chats[i].solved }));
export const tested = { charged: first.filter((v) => v.charged).length, wrong: first.filter((v) => v.charged && !v.solved).map((v) => v.key), limit: 0.1 };

// The last time a check found each rule in a chat.
const used = judge(start());
export const verified = Object.fromEntries(rules.map((r) => [r.id, chats.filter((_, i) => used[i].proof.some((p) => p.id === r.id)).map((c) => c.checked_at).sort().at(-1) ?? null]));

export const page = (state: State) => ({ state, rules, waits: WAITS, source, tested, varied, verified, chats: chats.map((c) => ({ key: c.key, customer: c.customer, agent: c.agent, checked_at: c.checked_at, requests: c.found.requests, solved: c.solved })) });

// Each change names the one thing a person did, so a stale page cannot overwrite the rest.
export function change(s: State, { type, value }: { type: string; value: any }): State {
  const no = () => { throw new Error("Not allowed"); };
  switch (type) {
    case "rules": if (!validEdits(value)) no(); return { ...s, rules: value };
    case "price": if (typeof value !== "number" || !(value > 0 && value < 10000) || Math.round(value * 100) / 100 !== value) no(); return { ...s, price: value };
    case "wait": if (!WAITS.includes(value)) no(); return { ...s, wait: value };
    case "flag": if (!chats.some((c) => c.key === value)) no(); return { ...s, flagged: s.flagged.includes(value) ? s.flagged.filter((k) => k !== value) : [...s.flagged, value] };
    case "decide": {
      if (!chats.some((c) => c.key === value.key) || !["charge", "skip", null].includes(value.answer)) no();
      const { [value.key]: _, ...decided } = s.decided;
      return { ...s, decided: value.answer ? { ...decided, [value.key]: value.answer } : decided };
    }
  }
  return no() as never;
}
