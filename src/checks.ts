import type { Finding } from "./engine.ts";
import type { Rule } from "./rules.ts";
import type { Turn } from "./types.ts";

// Two checks that come with the product instead of a company's policy. Each business chooses what they do to a charge.
const own = { limit: null, unit: "", applies: "", check_first: "no", quote: "", mode: "ask" } as const;
export const CHECKS: Rule[] = [
  { ...own, id: "settled", text: "The customer got what they first asked for." },
  { ...own, id: "unasked", text: "The customer asked for every change that was made." },
];
export type Hit = { turn: number; note: string; first?: string; got?: string };

const LOOKUP = /^(log|login|logout|sign|check|get|find|list|search|calculate|internal|transfer|exit)(_|$)/;
// Every change that went through, with its answer. Answers come back in the order the actions were sent.
export function changes(turns: Turn[]) {
  const open: Extract<Turn, { who: "action" }>[] = [], done: { name: string; input: unknown; turn: number; answer: number }[] = [];
  for (const t of turns) {
    if (t.who === "action") open.push(t);
    else if (t.who === "result") {
      const a = open.shift();
      if (a && !LOOKUP.test(a.name) && !t.error && !/^(no|false|error)\b/i.test(t.text)) done.push({ name: a.name, input: a.input, turn: a.n, answer: t.n });
    }
  }
  return done;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO = /\b\d{4}-(\d\d)-(\d\d)\b/g, NAMED = new RegExp(`\\b(${MONTHS.join("|")})[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? \\d{4}\\b)?`, "gi");
const day = (month: number, d: string) => `${MONTHS[month]} ${Number(d)}`;
const dates = (s: string) => [...[...s.matchAll(ISO)].map((m) => day(Number(m[1]) - 1, m[2])), ...[...s.matchAll(NAMED)].map((m) => day(MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()), m[2]))];
// Leaves out dates, years, and numbers that are part of a code such as CLM-002 or #W123.
const numbers = (s: string) => (s.replace(ISO, " ").replace(NAMED, " ").replace(/(\d),(?=\d{3}\b)/g, "$1").match(/(?<![\w#.-])[$€£]?-?\d+(?:\.\d+)?(?![\w-])/g) ?? []).map((x) => Number(x.replace(/[$€£]/, ""))).filter((n) => !(n >= 1990 && n <= 2035)).map((n) => n.toLocaleString("en-US"));
// Words in quotes, or filled in on a form line for the same field, such as "Policy type: Dental".
const named = (s: string, field: string[]) => [...[...s.matchAll(/["“]([^"”]{2,30})["”]/g)].map((m) => m[1]), ...[...s.matchAll(/^([^:\n]+): *([a-z ]{2,30})$/gim)].filter((m) => field.some((w) => m[1].toLowerCase().includes(w))).map((m) => m[2])];

const leaves = (v: unknown, key = ""): [string, unknown][] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => leaves(x, Array.isArray(v) ? key : k)) : [[key, v]]);

// The change used a value the customer gave only after giving a different one that nothing used.
export function settled(turns: Turn[]): Hit | null {
  const used = new Set(turns.flatMap((t) => (t.who === "action" ? leaves(t.input) : [])).flatMap(([, v]) => (typeof v === "number" ? [v.toLocaleString("en-US")] : [String(v).toLowerCase(), ...dates(String(v))])));
  for (const c of changes(turns)) for (const [key, v] of leaves(c.input)) {
    // Codes, and counts the customer never spoke of, are not something a person settles for.
    const text = String(v), date = dates(text)[0], words = key.toLowerCase().split("_").filter((w) => w.length > 3);
    if (typeof v === "number" ? !v : !date && !/^[a-z ]+$/i.test(text)) continue;
    const said = turns.flatMap((t, i) => {
      if (t.who !== "customer" || t.n > c.turn) return [];
      const before = turns[i - 1], talk = `${before?.who === "agent" ? before.text : ""} ${t.text}`.toLowerCase(), about = words.some((w) => talk.includes(w));
      return [{ n: t.n, text: t.text, values: date ? dates(t.text) : !about ? [] : typeof v === "number" ? numbers(t.text) : named(t.text, words) }];
    });
    const got = typeof v === "number" ? v.toLocaleString("en-US") : date ?? text;
    const at = said.find((t) => (typeof v === "number" ? numbers(t.text).includes(got) : date ? t.values.includes(got) : new RegExp(`\\b${text.replace(/\W/g, "\\$&")}\\b`, "i").test(t.text)));
    const first = at && said.filter((t) => t.n < at.n).flatMap((t) => t.values).find((x) => !used.has(x) && !used.has(x.toLowerCase()));
    if (first) return { turn: at.n, first, got, note: `First asked for ${first}, then took ${got}` };
  }
  return null;
}

// A change that no request in the finding points at. One request can need the same kind of change several times, and is then shown by one of them.
export function unasked(turns: Turn[], found: Finding): Hit | null {
  const at = new Set(found.requests.map((r) => r.evidence_turn)), all = changes(turns), asked = new Set(all.filter((x) => at.has(x.turn) || at.has(x.answer)).map((x) => x.name));
  const c = asked.size ? all.find((x) => !asked.has(x.name)) : undefined;
  return c ? { turn: c.turn, note: `Nobody asked for this change: ${c.name.replaceAll("_", " ")}` } : null;
}
