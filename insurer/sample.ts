import { readFileSync, writeFileSync } from "node:fs";
import { decide, type Finding } from "../src/engine.ts";
import type { Rule } from "../src/rules.ts";
import type { Turn } from "../src/types.ts";
import { readInsurer, sha } from "./read.ts";

// The source gives each chat its own version of one rulebook. These are the rules behind all the versions, found by the words they quote.
const RULES: [RegExp, string, string, string][] = [
  [/logged in previously/, "The customer must be signed in first.", "", "sign in"],
  [/must exist as a top-level key/, "The customer must have an account.", "", ""],
  [/must have an active policy|must not and can not be marked/, "The customer's policy must be active.", "", ""],
  [/income/, "Coverage can be at most {limit} of yearly income.", "%", "money"],
  [/valid insurance policy types/, "The policy type must be Health, Dental, Pharmacy or Vision.", "", ""],
  [/enroll?e?mn?e?nt period/, "Policy changes must be made within {limit} of enrollment.", "days", "change"],
  [/status of 'pending'/, "There must be no pending claims.", "", "claim"],
  [/maximum claimable amount/, "A claim must be under {limit}.", "$", "claim"],
  [/total amount of pending and approved/, "Earlier claims plus this one must stay within the coverage.", "", "claim"],
  [/status of 'denied'/, "Only a denied claim can be appealed.", "", "claim"],
  [/appeal period/, "Appeals must be made within {limit} of the claim date.", "days", "claim"],
  [/service type that match/, "The provider must fit the policy type or be on the customer's approved list.", "", "provider"],
  [/not already exist in the list/, "The provider must not already be on the approved list.", "", "provider"],
  [/availability of/, "The provider must be available.", "", "provider"],
  [/must be after the interaction time/, "The appointment must be in the future.", "", "appointment"],
  [/inactive policy|must be marked as 'inactive'/, "Only an inactive policy can be reactivated.", "", ""],
];
const plain = (s: string) => s.replace(/[*"]/g, "").replace(/\s+/g, " ").trim();
const which = (r: Rule) => RULES.findIndex(([pattern]) => pattern.test(plain(r.quote).toLowerCase()));

// Codes such as mayo_clinic_rochester read as names.
const named = (s: string) => s.replace(/\b[a-z]+(_[a-z0-9]+)+\b/g, (code) => code.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" "));

const NAMES: Record<string, string> = { login_user: "sign_in", logout_user: "sign_out", internal_check_username_exist: "check_username", internal_check_provider_exists: "check_provider", internal_check_claim_exists: "check_claim", internal_get_interaction_time: "get_current_time" };
const CHECKS = /^(sign|check|get)_/;
// The systems answer in Python's notation, sometimes as (worked, answer).
function answered(text: string): unknown {
  if (/^\d{4}-\d\d-\d\dT[\d:]+$/.test(text)) return text;
  const json = text.replace(/^\((True|False), ([\s\S]*)\)$/, "[$1, $2]").replace(/'/g, '"').replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false").replace(/\bNone\b/g, "null"), v = JSON.parse(json);
  return Array.isArray(v) && typeof v[0] === "boolean" ? v[1] : v;
}

const lines = (p: string) => readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const data = readInsurer(), byId = new Map(data.chats.map((c) => [c.id, c]));
const packs = new Map<string, Rule[]>(lines("data/packs/insurer-locked.jsonl").map((p) => [p.policy, p.rules]));
const quotes: Record<number, Record<string, number>> = {}, limits: Record<number, Record<string, number>> = {};
for (const pack of packs.values()) for (const r of pack) {
  const i = which(r); if (i < 0) continue;
  (quotes[i] ??= {})[plain(r.quote)] = (quotes[i][plain(r.quote)] ?? 0) + 1;
  if (r.limit !== null) (limits[i] ??= {})[r.limit] = (limits[i][r.limit] ?? 0) + 1;
}
const most = (counts: Record<string, number> = {}) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
const rules: Rule[] = RULES.map(([, text, unit, applies], i) => ({ id: `r${i + 1}`, text, limit: text.includes("{limit}") ? Number(most(limits[i])) : null, unit, applies, check_first: "no", quote: most(quotes[i])!, mode: "stop" }));

const chats = (lines("data/runs/insurer-locked.jsonl") as { id: string; found: Finding }[]).sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, found }, n) => {
  const c = byId.get(id)!, pack = packs.get(sha(c.policy))!, waiting: string[] = [];
  const turns = c.turns.map((t): Turn | { n: number; who: string } => {
    if (t.who === "action") {
      const name = NAMES[t.name] ?? t.name, { identification: _, ...input } = t.input as Record<string, unknown>;
      waiting.push(name);
      return { n: t.n, who: "action", name, input };
    }
    if (t.who === "result") {
      const v = answered(t.text), failed = v === false && !CHECKS.test(waiting[0]);
      waiting.shift();
      return { n: t.n, who: "result", text: typeof v === "string" ? v : typeof v === "boolean" ? (v ? "Yes" : "No") : JSON.stringify(v), error: failed };
    }
    return { n: t.n, who: t.who };
  });
  const used = pack.filter((r) => which(r) >= 0).map((r) => ({ id: r.id, of: `r${which(r) + 1}`, limit: rules[which(r)].limit === null ? null : r.limit, check_first: r.check_first, mode: r.mode }));
  for (const r of pack) if (which(r) < 0 && found.rules.some((f) => f.id === r.id && f.result !== "met")) throw new Error(`A rule that decided ${id} has no place in the list: ${r.text}`);
  return { key: String(n + 1), solved: data.official[id], state: decide(found, pack, c.turns).state, turns, found: { ...found, requests: found.requests.map((r) => ({ ...r, request: named(r.request), note: named(r.note) })), rules: found.rules.filter((f) => used.some((u) => u.id === f.id)).map((f) => ({ ...f, note: named(f.note) })) }, rules: used };
});
const source = { name: "SOPBench", authors: "Zekun Li and others", link: "https://github.com/Leezekun/SOPBench", licence: "CC BY 4.0", licence_link: "https://creativecommons.org/licenses/by/4.0/" };
writeFileSync("app/sample.json", `${JSON.stringify({ source, rules, chats })}\n`);
const charged = chats.filter((c) => c.state === "charge");
console.log(`${chats.length} chats, ${charged.length} charged, ${charged.filter((c) => !c.solved).length} of them not solved`);
