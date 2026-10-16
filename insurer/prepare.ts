import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DIR, readInsurer, sha } from "./read.ts";

if (existsSync("insurer/frozen.json")) throw new Error("The test set is already locked");

const { chats, official, dropped } = readInsurer();
writeFileSync("data/insurer.json", JSON.stringify(chats));
writeFileSync("data/insurer-truth.json", JSON.stringify(official));
writeFileSync("insurer/frozen.json", JSON.stringify({
  locked_at: new Date().toISOString(),
  source: "https://github.com/Leezekun/SOPBench",
  source_commit: readFileSync(`${DIR}/COMMIT`, "utf8").trim(),
  licence: "CC BY 4.0",
  customers: "simulated",
  use: "scored once, after the checker and its limits are frozen",
  deciding_label: "the source's own rule check: right final record, allowed by the rules, and required checks done",
  pass_marks: { not_solved_among_billed_max: 0.1, solved_billed_min: 0.9, unclear_max: 0.15 },
  chats: chats.length,
  customer_requests: new Set(chats.map((c) => c.task)).size,
  rule_versions: new Set(chats.map((c) => c.policy)).size,
  dropped,
  sha256: { chats: sha(readFileSync("data/insurer.json")), official: sha(readFileSync("data/insurer-truth.json")) },
}, null, 2) + "\n");
console.log(readFileSync("insurer/frozen.json", "utf8"));
