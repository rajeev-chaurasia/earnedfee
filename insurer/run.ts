import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { buildCheck, decide, type Finding } from "../src/engine.ts";
import { gemini, Stop } from "../src/gemini.ts";
import { DRAFT, DRAFT_SCHEMA, toRules, type Rule } from "../src/rules.ts";
import { marks, range } from "../src/score.ts";
import { readInsurer, sha } from "./read.ts";

const { values: a } = parseArgs({ options: { set: { type: "string" }, cap: { type: "string" } } });
if (!["practice", "locked"].includes(a.set!) || !a.cap) throw new Error("Need --set practice|locked and --cap");
const data = readInsurer(), locked = a.set === "locked";
let chats = locked ? data.chats : data.practice;
const truth = locked ? data.official : data.practiceOfficial;
if (locked) {
  const { sha256 } = JSON.parse(readFileSync("insurer/frozen.json", "utf8")), checker = JSON.parse(readFileSync("insurer/checker-frozen.json", "utf8"));
  if (sha(JSON.stringify(chats)) !== sha256.chats || sha(JSON.stringify(truth)) !== sha256.official) throw new Error("The test set has changed since it was locked");
  for (const [file, hash] of Object.entries(checker.sha256)) if (sha(readFileSync(file)) !== hash) throw new Error(`${file} has changed since the checker was frozen`);
  // The budget covers one chat for each customer request. The order was shuffled when the set was locked, so the first one is a fair pick.
  chats = chats.filter((c, i) => chats.findIndex((x) => x.task === c.task) === i);
}
const lines = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const PACKS = `data/packs/insurer-${a.set}.jsonl`, OUT = `data/runs/insurer-${a.set}.jsonl`;
const g = gemini(`insurer-${a.set}`, Number(a.cap));
let failed = 0, stopped = "";
async function each<T>(queue: T[], work: (item: T) => Promise<void>) {
  await Promise.all(Array.from({ length: 24 }, async () => {
    for (let x = queue.shift(); x && !stopped; x = queue.shift()) {
      try { await work(x); } catch (e) { if (e instanceof Stop) stopped = e.message; else { failed++; console.error(String(e)); } }
    }
  }));
}

const packs = new Map<string, Rule[]>(lines(PACKS).map((p) => [p.policy, p.rules]));
await each([...new Set(chats.map((c) => c.policy))].filter((p) => !packs.has(sha(p))), async (policy) => {
  const key = sha(policy), { rules, unsourced } = toRules(await g.ask<any[]>(key, DRAFT, `<policy>\n${policy}\n</policy>`, DRAFT_SCHEMA, (x) => { if (!x.length) throw new Error("No rules"); }), policy);
  packs.set(key, rules);
  appendFileSync(PACKS, JSON.stringify({ policy: key, rules, unsourced }) + "\n");
});
console.log(`${packs.size} rule lists, $${g.used().toFixed(2)}`);
if (failed || stopped) { console.error(stopped || "Some rule lists failed; run again to retry them"); process.exit(1); }

const done = new Set(lines(OUT).map((r) => r.id));
await each(chats.filter((c) => !done.has(c.id)), async (c) => {
  const { system, text, schema } = buildCheck(c.turns, packs.get(sha(c.policy))!, c.policy);
  const found = await g.ask<Finding>(c.id, system, text, schema, (x) => { if (!x.rules || !x.requests || !x.not_needed) throw new Error("Incomplete"); });
  appendFileSync(OUT, JSON.stringify({ id: c.id, found }) + "\n");
});
console.log(`$${g.used().toFixed(2)} this run, $${g.total().toFixed(2)} in total`);
// Results stay closed until every chat has been checked, so a partial score can never steer a rerun.
if (failed || stopped || lines(OUT).length !== chats.length) { console.error(stopped || `${failed} failed; run again to retry them`); process.exit(1); }

const byId = new Map(chats.map((c) => [c.id, c]));
const rows = lines(OUT).map((r) => { const c = byId.get(r.id)!, v = decide(r.found, packs.get(sha(c.policy))!, c.turns); return { id: c.id, task: c.task, solved: truth[c.id], score: { charge: 100, ask: 50, skip: 0 }[v.state], state: v.state, why: v.why }; });
const cut = { bill: 100, reject: 40 }, m = marks(rows, cut), pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const line = (name: string, key: "wrongShare" | "solvedBilled" | "unclear") => { const [lo, hi] = range(rows, cut, key); console.log(`${name}: ${pct(m[key])} (${pct(lo)} to ${pct(hi)})`); };
console.log(`${rows.length} chats, ${rows.filter((r) => !r.solved).length} not solved, ${m.billed} charged`);
line("Not solved among charged, limit 10%", "wrongShare"); line("Solved chats charged, at least 90%", "solvedBilled"); line("Sent to a person, limit 15%", "unclear");
if (!locked) for (const r of rows) console.log(`${r.solved ? "solved  " : "UNSOLVED"} ${r.state} ${r.id}: ${r.why}`);
