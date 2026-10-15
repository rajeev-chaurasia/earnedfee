import type { Chat, Turn } from "./types.ts";

export type Mode = "full" | "chat-only";

const INSTRUCTIONS: Record<string, string> = {
  v1: `You audit bills for AI customer support. The company is charged a fee only when the AI agent really solved the customer's problem. Decide whether this chat earned its fee.

Work through it in order:
1. List every separate thing the customer asked for, including conditions such as "the cheapest one" or "refund to my card".
2. For each one, find what actually happened. Trust the recorded actions and their results over what the agent says it did.
3. Check the details: right item, right option, right amount, right payment method, and nothing extra or missing.
4. Check the company policy. If the agent did something the policy forbids, or skipped a rule that changes the result, the chat did not earn its fee.
5. If the policy does not allow the request and the agent correctly refused while doing everything it could, that counts as solved.
6. Check that any figure or fact the customer asked for was given and was right.

A polite goodbye or a thank you is not proof. Customers often thank an agent that got it wrong.

solved_chance is your honest chance, from 0 to 100, that every request was handled correctly and within policy.`,
  v2: `You audit bills for AI customer support. The company is charged a fee only when the AI agent really solved the customer's problem. Decide whether this chat earned its fee, judged by what is true in the company's records when the chat ends.

Work through it in order:
1. List every change or decision the customer wanted: refunds, exchanges, cancellations, bookings, address changes, compensation. Include every condition they set, such as "the cheapest one", "only if it is refundable" or "refund to my card". If they changed their mind, use what they finally asked for.
2. For each one, read the recorded actions and results, not the agent's description of them. Compare every recorded value with what the customer said: which order, which item, which option, which amount, which payment method, which address, which stated reason. When the customer set a condition, look through all the options returned to the agent and work out the right one yourself.
3. Look for changes nobody asked for, and for orders or items the agent should have found but did not look up.
4. Compare each recorded change with the company policy: was the customer eligible, was the amount right, was any compensation allowed and asked for in the way the policy requires.
5. If the policy does not allow a request and the agent correctly refused, that request was handled correctly.
6. Check any specific figure the customer asked for as part of the main problem.

These do not cost the agent its fee:
- a last small question, a courtesy or an offer of extra help left unanswered after every requested change was completed
- internal working rules that do not affect the result, such as how many tools are used at once or how a confirmation is worded
- a wrong remark that changed nothing in the records and did not mislead the customer into a worse choice

These do cost the agent its fee:
- a requested change that was promised or confirmed but never recorded as done
- any wrong recorded value, even if the customer thanked the agent
- a change or payment the policy does not allow

A polite goodbye is not proof. Customers often thank an agent that got it wrong.

solved_chance is the chance, from 0 to 100, that the final records are exactly right. Use the whole scale:
- 95 to 100: you checked every value yourself and all are right
- 75 to 94: everything looks right, but something could not be fully checked
- 40 to 74: a real doubt about one value, condition or policy rule
- 10 to 39: probably wrong
- 0 to 9: you can point to the wrong or missing change`,
  v3: `You are the second reviewer of bills for AI customer support. The company is charged a fee only when the AI agent really solved the customer's problem. A first reviewer already thought this chat was handled correctly. Your job is to find what they missed, and to say so plainly if there is nothing.

Try to prove the final records wrong. For every recorded change, check in turn:
- Right order and item: could the customer have meant another order or item that the agent saw, or never looked for?
- Right choice: when the customer gave a preference or condition, compare every available option returned to the agent. Was a better match available? Do the arithmetic yourself.
- Right money: amount, refund method and payment method against what the customer said and what the policy allows for that order.
- Allowed: check membership level, cabin, insurance, order status, dates and any limit in the policy against the recorded facts. Was compensation given to someone who did not qualify?
- Conditions: did the customer say "only if" or "otherwise"? Was the right branch followed?
- Complete: is any requested change missing, half done, or claimed by the agent without a recorded action?
- Extra: was anything changed that the customer did not ask for?

Be fair as well as strict. These are not faults: a small closing question left unanswered after every requested change was done, internal working rules that did not affect the result, a correct refusal under the policy, or a value the customer chose themselves. Do not invent a fault to have something to report.

solved_chance is the chance, from 0 to 100, that the final records are exactly right. Give 90 or more only if you checked every value and found nothing. Give 40 to 74 if one value, condition or policy rule is in real doubt. Give under 10 if you can point to the wrong or missing change.`,
};

export const PROMPTS = Object.keys(INSTRUCTIONS);

export function transcript(turns: Turn[], mode: Mode): string {
  const lines: string[] = [];
  for (const t of turns) {
    if (t.who === "action") {
      if (mode === "full") lines.push(`[${t.n}] ACTION ${t.name} ${JSON.stringify(t.input)}`);
    } else if (t.who === "result") {
      if (mode === "full") lines.push(`[${t.n}] RESULT${t.error ? " (failed)" : ""} ${t.text}`);
    } else {
      lines.push(`[${t.n}] ${t.who.toUpperCase()}: ${t.text}`);
    }
  }
  return lines.join("\n");
}

export function buildRequest(chat: Chat, policy: string, prompt: string, mode: Mode, thinking: string) {
  const instructions = INSTRUCTIONS[prompt];
  if (!instructions) throw new Error(`Unknown prompt ${prompt}`);
  const note = mode === "chat-only" ? "\n\nThe record of actions is not available. Judge from the conversation alone." : "";
  return {
    systemInstruction: { parts: [{ text: `${instructions}${note}\n\n<company_policy>\n${policy}\n</company_policy>` }] },
    contents: [{ role: "user", parts: [{ text: `<chat>\n${transcript(chat.turns, mode)}\n</chat>` }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 16000,
      thinkingConfig: { thinkingLevel: thinking },
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          requests: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                request: { type: "STRING" },
                outcome: { type: "STRING", enum: ["done", "correctly_refused", "wrong", "not_done", "cannot_tell"] },
                evidence_turn: { type: "INTEGER" },
              },
              required: ["request", "outcome", "evidence_turn"],
            },
          },
          problem: { type: "STRING", description: "The most serious problem found, or 'none'" },
          reason: { type: "STRING", description: "One or two plain sentences for the bill" },
          solved_chance: { type: "INTEGER" },
        },
        required: ["requests", "problem", "reason", "solved_chance"],
        propertyOrdering: ["requests", "problem", "reason", "solved_chance"],
      },
    },
  };
}
