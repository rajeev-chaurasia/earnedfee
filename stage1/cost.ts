import { existsSync, readFileSync } from "node:fs";

// Gemini 3.8 Flash dollars per million tokens. The introductory price ends on 31 December 2026.
export function costOf(usage: any, now = new Date()): number {
  const [input, output] = now < new Date("2026-12-31T00:00:00Z") ? [0.75, 3.75] : [1.5, 7.5];
  const out = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  return ((usage.promptTokenCount ?? 0) * input + out * output) / 1e6;
}

export function spent(ledger: string): number {
  if (!existsSync(ledger)) return 0;
  return readFileSync(ledger, "utf8").trim().split("\n").filter(Boolean).reduce((sum, l) => sum + JSON.parse(l).cost, 0);
}
