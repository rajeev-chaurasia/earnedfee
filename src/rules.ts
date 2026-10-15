export type Mode = "stop" | "ask" | "off";
export type Rule = {
  id: string;
  text: string;          // may contain {limit}
  limit: number | null;
  unit: string;
  applies: string;
  check_first: "no" | "records" | "customer";  // where the document says this must be confirmed before acting
  quote: string;
  mode: Mode;
};

export const DRAFT = `You turn a company's support policy into a short list of rules a biller can check against one finished support chat. The company pays only for chats that were handled correctly, so keep the rules that decide whether a change was allowed and correct.

Write one rule for each separate condition:
- who or what qualifies for a change
- limits on amounts, counts, dates and times
- how a refund, payment or compensation must be made
- steps the policy requires before a change, such as signing the customer in or looking something up
- things the agent must never do

If the policy lists conditions separately for each kind of request, write them separately for each kind, and say which kind in "applies". If only one of several conditions has to hold, keep them together in one rule that says so.

For each rule:
- text: under 14 plain words, no codes or field names. If the rule has one number that a company might change, write {limit} in its place. The unit is added after it, so do not write the unit in the text: "File within {limit}" with unit "days".
- limit and unit: that number and its unit, such as "$", "hours" or "bags". Otherwise null and "".
- applies: which requests the rule is for, in a few words.
- check_first: does the policy say something must be confirmed before the agent makes the change?
  "records": yes, by looking up a fact that is already in the company's systems before the change, such as a status, a membership, a balance or a sign-in. A general instruction to verify every condition first counts for every such fact.
  "customer": yes, by getting something from the customer, such as a reason or a yes.
  "no": everything else. Always "no" for rules about what the change itself contains or does, such as its price, the amount paid out, what may be altered, or how often it is done.
- quote: the exact words from the policy, copied character for character from one place, at most 300 characters.
- matters: false for working habits that cannot make a change wrong, such as how many tools are used at once, wording, tone, how confirmation is worded, or reminders to the customer. True for everything else.

Do not add a rule the policy does not contain. Leave out plain descriptions of the data.`;

export const DRAFT_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      text: { type: "STRING" }, limit: { type: "NUMBER", nullable: true }, unit: { type: "STRING" }, applies: { type: "STRING" },
      check_first: { type: "STRING", enum: ["no", "records", "customer"] }, quote: { type: "STRING" }, matters: { type: "BOOLEAN" },
    },
    required: ["text", "limit", "unit", "applies", "check_first", "quote", "matters"],
  },
};

const single = (w: string) => w.replace(/s$/, "");
type Drafted = Omit<Rule, "id" | "mode"> & { matters: boolean };
const plain = (s: string) => s.replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

// A rule whose quote is not in the document was not written by the company, so it never reaches the list.
export function toRules(drafted: Drafted[], document: string): { rules: Rule[]; unsourced: string[] } {
  const source = plain(document), rules: Rule[] = [], unsourced: string[] = [];
  for (const { matters, ...d } of drafted) {
    if (!plain(d.quote) || !source.includes(plain(d.quote))) { unsourced.push(d.text); continue; }
    if (d.text.includes("{limit}") !== (d.limit !== null)) { d.text = d.text.replace("{limit}", String(d.limit ?? "the limit")); d.limit = null; }
    // "at most {limit} bags" with the unit "bags" would otherwise read "3 bags bags".
    const after = d.text.split("{limit}")[1]?.toLowerCase().trim().split(/\s+/).slice(0, 2).map(single) ?? [];
    if (d.unit.toLowerCase().split(/\s+/).some((w) => after.includes(single(w)))) d.unit = "";
    rules.push({ id: `r${rules.length + 1}`, ...d, mode: matters ? "stop" : "off" });
  }
  return { rules, unsourced };
}

export const ruleText = (r: Rule) => {
  const n = r.limit?.toLocaleString("en-US") ?? "";
  return r.text.replace("{limit}", !r.unit ? n : /^[$€£]$/.test(r.unit) ? r.unit + n : `${n} ${r.unit}`);
};
