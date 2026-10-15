import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { costOf, spent } from "../stage1/cost.ts";

export const MODEL = "gemini-3.8-flash";
const LEDGER = "data/ledger.jsonl";
const PROJECT_CAP = 75;
// Calls already in flight finish after a cap is reached, so each one reserves its likely worst cost,
// and near the limit new calls wait for the open ones instead of giving up.
const RESERVE = 0.05;

export class Stop extends Error {}

export function gemini(run: string, runCap: number) {
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) throw new Error("Set GOOGLE_CLOUD_PROJECT");
  const url = `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${MODEL}:generateContent`;
  const before = spent(LEDGER);
  let used = 0, open = 0, token = "", tokenAt = 0;
  const auth = () => {
    if (Date.now() - tokenAt > 30 * 60_000) { token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim(); tokenAt = Date.now(); }
    return token;
  };

  async function ask<T>(id: string, system: string, text: string, schema: object, check: (answer: T) => void): Promise<T> {
    // A few chats send the model round in circles until it runs out of room. A second try with less thinking ends.
    const body = (level: string) => JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 10000, thinkingConfig: { thinkingLevel: level }, responseMimeType: "application/json", responseSchema: schema },
    });
    let problem = "", level = "medium";
    for (let attempt = 0; attempt < 5; attempt++) {
      const full = () => used + (open + 1) * RESERVE > Math.min(runCap, PROJECT_CAP - before);
      while (full() && open > 0) await new Promise((r) => setTimeout(r, 200));
      if (full()) throw new Stop(`Spending limit reached at $${used.toFixed(2)} for this run`);
      open++;
      try {
        const res = await fetch(url, { method: "POST", body: body(level), signal: AbortSignal.timeout(120_000), headers: { Authorization: `Bearer ${auth()}`, "Content-Type": "application/json" } });
        if ([400, 401, 403, 404].includes(res.status)) throw new Stop(`${res.status}: ${(await res.text()).slice(0, 400)}`);
        if (!res.ok) throw new Error(String(res.status));
        const data: any = await res.json();
        const cost = costOf(data.usageMetadata);
        used += cost;
        appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), run, id, cost, usage: data.usageMetadata }) + "\n");
        if (data.candidates[0].finishReason === "MAX_TOKENS") level = "low";
        const answer = JSON.parse(data.candidates[0].content.parts.filter((p: any) => !p.thought).map((p: any) => p.text).join(""));
        check(answer);
        return answer;
      } catch (e) {
        if (e instanceof Stop) throw e;
        problem = String(e);
      } finally { open--; }
      await new Promise((r) => setTimeout(r, Math.min(20_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
    }
    throw new Error(`${id}: ${problem}`);
  }
  return { ask, used: () => used, total: () => before + used };
}
