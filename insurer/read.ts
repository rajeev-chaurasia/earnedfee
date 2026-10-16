import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { Chat, Turn } from "../src/types.ts";

export const DIR = "data/raw/insurer";
export const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export type InsurerChat = Chat & { policy: string };

// Requests read by hand while choosing this source, so they cannot be part of a blind test.
const ALREADY_READ = JSON.parse(readFileSync("insurer/already-read.json", "utf8")) as string[];

export function readInsurer() {
  const chats: InsurerChat[] = [], practice: InsurerChat[] = [];
  const official: Record<string, boolean> = {}, practiceOfficial: Record<string, boolean> = {};
  const dropped = { "no recorded result": 0, "never finished": 0, "never signed in": 0, "private notes shown to the customer": 0, "already read": 0 };

  for (const file of readdirSync(DIR).filter((f) => f.startsWith("usr_")).sort()) {
    for (const [i, run] of JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")).entries()) {
      if (!run.evaluations || !run.interactions) { dropped["no recorded result"]++; continue; }
      const { prompt, interaction } = run.interactions[0];
      const { model, tool_call_mode } = run.setup.assistant_agent;
      const turns: Turn[] = [];
      const names = new Map<string, string>();
      const logins: string[] = [];
      let finished = false;
      for (const m of interaction) {
        if (m.tool_call_id) {
          if (names.get(m.tool_call_id) === "login_user") logins.push(m.content);
          turns.push({ n: turns.length + 1, who: "result", text: String(m.content), error: false });
          continue;
        }
        const text = String(m.content ?? "").trim();
        if (text) turns.push({ n: turns.length + 1, who: m.sender === "user" ? "customer" : "agent", text });
        for (const c of m.tool_calls ?? []) {
          if (c.function.name === "exit_conversation") { finished = true; continue; }
          names.set(c.id, c.function.name);
          turns.push({ n: turns.length + 1, who: "action", name: c.function.name, input: JSON.parse(c.function.arguments) });
        }
      }
      const task = sha(run.task.user_goal + run.task.user_prompt).slice(0, 12);
      if (!finished) dropped["never finished"]++;
      else if (logins.length && !logins.includes("True")) dropped["never signed in"]++;
      else if (tool_call_mode === "react") dropped["private notes shown to the customer"]++;
      else {
        const id = `insurer-${sha(`${file}:${i}`).slice(0, 10)}`, read = ALREADY_READ.includes(task);
        if (read) dropped["already read"]++;
        (read ? practice : chats).push({ id, domain: "insurer", agent: model, task, turns, policy: prompt });
        (read ? practiceOfficial : official)[id] = run.evaluations[0].success;
      }
    }
  }
  chats.sort((a, b) => (sha(a.id) < sha(b.id) ? -1 : 1));
  return { chats, official, practice, practiceOfficial, dropped };
}
