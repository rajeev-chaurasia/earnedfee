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

const grouped = (s: string) => s.replace(/\b\d{5,}\b|(?<=\$|amount |amount of )\d{4}\b/g, (n) => Number(n).toLocaleString("en-US"));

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

// Passwords are typed into the chats as well as sent to the sign-in, so every one that was ever used is blanked out everywhere.
const secrets = new Set<string>();
for (const c of data.chats) for (const t of c.turns) if (t.who === "action") { const id = (t.input as Record<string, unknown>).identification; if (typeof id === "string" ? id : id) secrets.add(typeof id === "string" ? id : JSON.stringify(id)); }
// A password can also be typed and never sent, so anything shaped like one goes too.
const PASSWORD = /\b(?=\w*[a-z][A-Z])(?=\w*[A-Z]{2})[A-Za-z0-9]{12,}\b/g;
const hidden = (text: string) => [...secrets].sort((a, b) => b.length - a.length).reduce((s, x) => s.replaceAll(x, "[hidden]").replaceAll(x.replace(/[.,]+$/, ""), "[hidden]"), text).replace(PASSWORD, "[hidden]");

// The source names each agent by its model. The page only needs to tell them apart.
const agents = [...new Set(data.chats.map((c) => c.agent))].sort();
const checked = new Map<string, string>(lines("data/ledger.jsonl").filter((l) => l.run === "insurer-locked").map((l) => [l.id, l.at]));

// The source's customers write like a form and share two names. words.txt says the same things the way people type, a little at a time, under a name of their own.
// "|" starts a new message, ">>" is the agent asking and "<<" the answer.
type Said = { who: "customer" | "agent"; text: string };
const words = readFileSync("insurer/words.txt", "utf8").split(/^# /m).slice(1).map((block) => {
  const [top, ...rest] = block.trim().split("\n"), said = new Map<number, Said[]>();
  for (const line of rest) {
    const [, n, text] = line.match(/^(\d+): (.+)$/)!;
    said.set(Number(n), text.split(/ (?:>>|<<) /).map((part, i) => ({ who: i % 2 ? "agent" : "customer", text: part.split(" | ").join("\n") })));
  }
  return { name: top.replace(/^\d+ /, ""), said };
});
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// The figures, dates, claim numbers and policy types in a text, however they were typed.
const facts = (text: string) => new Set(text.toLowerCase().replace(/(\d),(?=\d{3})/g, "$1").replace(/(\d(?:\.\d+)?) million/g, (_, n) => String(n * 1e6)).replace(/\d{4}-(\d\d)-(\d\d)/g, (_, m, d) => `${MONTHS[m - 1]}${Number(d)}`).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d+)(, \d{4})?/g, "$1$2").match(/clm-\d+|[a-z]{3}\d{1,2}\b|\b\d{3,}|health\b|dental|vision|life|invalid/g) ?? []);

const lost: string[] = [];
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
      return { n: t.n, who: "result", text: typeof v === "string" ? hidden(v) : typeof v === "boolean" ? (v ? "Yes" : "No") : JSON.stringify(v), error: failed };
    }
    return { n: t.n, who: t.who, text: hidden(t.text) };
  });
  const used = pack.filter((r) => which(r) >= 0).map((r) => ({ id: r.id, of: `r${which(r) + 1}`, limit: rules[which(r)].limit === null ? null : r.limit, check_first: r.check_first, mode: r.mode, ...(plain(r.quote) !== rules[which(r)].quote && { quote: plain(r.quote) }) }));
  for (const r of pack) if (which(r) < 0 && found.rules.some((f) => f.id === r.id && f.result !== "met")) throw new Error(`A rule that decided ${id} has no place in the list: ${r.text}`);
  const { name: customer, said } = words[n], renamed = (text: string) => text.replace(/Henry Smith|Zhang Jia Ming/g, customer).replace(/\bHenry\b/g, customer.split(" ")[0]);
  const shown: Record<string, unknown>[] = [], moved = new Map<number, number>(), split = new Map<number, Said[]>();
  for (const t of turns as (Record<string, unknown> & { n: number; who: string; text: string })[]) {
    if (t.who !== "customer") {
      moved.set(t.n, shown.push({ ...JSON.parse(renamed(JSON.stringify(t))), n: shown.length + 1, ...(t.who === "agent" && { text: renamed(t.text).replace(/\*\*|`/g, "").replace(/\b(mayo|johns|kaiser|cleveland)_\w+/g, named) }) }));
      continue;
    }
    const parts = said.get(t.n);
    if (!parts) throw new Error(`Chat ${n + 1} has no words for turn ${t.n}`);
    moved.set(t.n, shown.length + parts.length);
    split.set(t.n, parts);
    for (const p of parts) shown.push({ n: shown.length + 1, ...p });
  }
  // The agent acted on what the customer had told it by then, so all of that must still be said before the action.
  const told = (list: { who: string; n: number; text?: string }[], by: number) => facts(list.filter((t) => t.who === "customer" && t.n < by).map((t) => t.text).join("\n"));
  for (const t of turns) if (t.who === "action") {
    const was = told(turns as never, t.n), now = told(shown as never, moved.get(t.n)!);
    for (const x of facts(JSON.stringify(t))) if (was.has(x) && !now.has(x)) lost.push(`${n + 1}: ${x}`);
  }
  // Proof that was in one long message now sits in the part that gives the same figure, or else the policy type.
  const place = (turn: number, figure = "") => {
    const parts = split.get(turn); if (!parts) return moved.get(turn) ?? 0;
    const at = (wanted: string[]) => parts.findIndex((p) => p.who === "customer" && wanted.some((x) => facts(p.text).has(x))), i = [at([...facts(figure)]), at(["health", "dental", "vision"]), parts.length - 1].find((x) => x >= 0)!;
    return moved.get(turn)! - parts.length + 1 + i;
  };
  return { key: String(n + 1), customer, agent: `Agent ${"ABCDEFGH"[agents.indexOf(c.agent)]}`, checked_at: checked.get(id)!, solved: data.official[id], state: decide(found, pack, c.turns).state, turns: shown, found: { ...found, requests: found.requests.map((r) => ({ ...r, evidence_turn: place(r.evidence_turn), request: renamed(grouped(named(r.request))), note: renamed(named(r.note)) })), rules: found.rules.filter((f) => used.some((u) => u.id === f.id)).map((f) => ({ ...f, evidence_turn: place(f.evidence_turn, f.left), action_turn: place(f.action_turn), note: renamed(named(f.note)) })) }, rules: used };
});
if (lost.length) throw new Error(`Facts missing from the reworded chats: ${[...new Set(lost)].join(", ")}`);
const left = JSON.stringify(chats);
if ([...secrets].some((x) => left.includes(x)) || left.match(PASSWORD)) throw new Error("A password is still in the sample");
if (/Henry|Smith|Zhang Jia|stubborn/.test(left)) throw new Error("A name or line from the test script is still in the sample");
const source = { name: "SOPBench", authors: "Zekun Li and others", link: "https://github.com/Leezekun/SOPBench", licence: "CC BY 4.0", licence_link: "https://creativecommons.org/licenses/by/4.0/" };
writeFileSync("app/sample.json", `${JSON.stringify({ source, rules, chats })}\n`);
const charged = chats.filter((c) => c.state === "charge");
console.log(`${chats.length} chats, ${charged.length} charged, ${charged.filter((c) => !c.solved).length} of them not solved`);
