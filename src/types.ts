export type Turn =
  | { n: number; who: "customer" | "agent"; text: string }
  | { n: number; who: "action"; name: string; input: unknown }
  | { n: number; who: "result"; text: string; error: boolean };

export type Chat = { id: string; domain: string; agent: string; task: string; turns: Turn[] };

export type Answer = {
  requests: { request: string; outcome: string; evidence_turn: number }[];
  problem: string;
  reason: string;
  solved_chance: number;
};
