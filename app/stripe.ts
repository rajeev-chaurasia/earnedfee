import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Sent = { n: number; at: number; on: boolean };
type Entry = { at: number; key: string; change: "added" | "removed" };
type Step = { n: number; at: number; change: "added" | "removed"; cancel?: boolean };
type Saved = { off?: boolean; synced?: number; log?: Entry[]; run: string; price: number; account: string; customer?: string; meter?: string; cost?: string; subscription?: string; sent: Record<string, Sent>; pending?: Record<string, Step>; tried?: number };
const HOUR = 60 * 60 * 1000;

export function readKey(path = ".env") {
  const key = existsSync(path) ? readFileSync(path, "utf8").match(/^STRIPE_KEY=(\S+)/m)?.[1] ?? "" : "";
  if (key && !/^(sk|rk)_test_/.test(key)) throw new Error("This is not a test key, so it was not used");
  return key;
}

const flat = (o: object, at = ""): [string, string][] => Object.entries(o).flatMap(([k, v]) => { const name = at ? `${at}[${k}]` : k; return typeof v === "object" ? flat(v, name) : [[name, String(v)]] as [string, string][]; });

export function stripe(path: string, { key = readKey, http = fetch, now = Date.now } = {}) {
  let saved: Saved | null = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null, line: Promise<unknown> = Promise.resolve();
  const save = () => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(`${path}.tmp`, JSON.stringify(saved, null, 2)); renameSync(`${path}.tmp`, path); };
  // One job at a time, so two open pages cannot both send the same chat.
  const queue = <T>(job: () => Promise<T>) => { const next = line.then(job, job); line = next.catch(() => {}); return next; };

  async function call(method: "GET" | "POST", url: string, body: object = {}, once?: string) {
    const r = await http(`https://api.stripe.com/v1/${url}`, {
      method, signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${key()}`, "Stripe-Version": "2026-12-16.endive", ...(once && { "Idempotency-Key": once }) },
      ...(method === "POST" && { body: new URLSearchParams(flat(body)) }),
    });
    const data = await r.json() as any;
    if (!r.ok) throw new Error(data.error?.message ?? `Stripe answered ${r.status}`);
    if (data.livemode) throw new Error("Stripe answered in live mode, so this was stopped");
    return data;
  }

  const ready = () => Boolean(saved?.subscription);
  const event = () => `solved_chat_${saved!.run}`;

  // Each step is saved, so a connection that stops half way carries on without making anything twice.
  const connect = (name: string, price: number) => queue(async () => {
    if (ready()) { delete saved!.off; return save(); }
    const account = (await call("GET", "account")).id;
    saved ??= { run: randomUUID().slice(0, 8), price, account, sent: {} };
    if (saved.account !== account) throw new Error("The key belongs to a different Stripe account");
    const s = saved, make = async (field: "customer" | "meter" | "cost" | "subscription", url: string, body: object) => { if (!s[field]) { s[field] = (await call("POST", url, body, `${s.run}-${field}`)).id; save(); } };
    save();
    await make("customer", "customers", { name, email: "billing@example.com" });
    await make("meter", "billing/meters", { display_name: "Solved chats", event_name: event(), default_aggregation: { formula: "sum" }, customer_mapping: { type: "by_id", event_payload_key: "stripe_customer_id" }, value_settings: { event_payload_key: "value" } });
    await make("cost", "prices", { currency: "usd", unit_amount: Math.round(s.price * 100), recurring: { interval: "month", usage_type: "metered", meter: s.meter }, product_data: { name: "Solved chat" } });
    await make("subscription", "subscriptions", { customer: s.customer, items: { 0: { price: s.cost } }, collection_method: "send_invoice", days_until_due: 30 });
  });

  const todo = (earned: string[]) => ({
    add: earned.filter((k) => !saved?.sent[k]?.on),
    remove: Object.keys(saved?.sent ?? {}).filter((k) => saved!.sent[k].on && !earned.includes(k)),
  });

  const count = (id: string, value: number) => call("POST", "billing/meter_events", { event_name: event(), identifier: id, payload: { value, stripe_customer_id: saved!.customer } }, id)
    .catch((e) => { if (!/already exists with identifier/i.test(e.message)) throw e; });

  // Nothing in Stripe is changed. Charges stop being sent until it is connected again.
  const disconnect = () => queue(async () => { if (saved) { saved.off = true; save(); } });

  const done = (k: string, { n, at, change }: Step) => {
    const { sent, pending } = saved!;
    sent[k] = change === "added" ? { n, at, on: true } : { n, at: sent[k].at, on: false };
    saved!.log!.push({ at: now(), key: k, change });
    delete pending![k];
    save();
  };

  // Saved before it is sent, so a step whose answer was lost is known and finished first.
  const step = async (k: string, s: Step) => {
    const id = `${saved!.run}-${k}-${s.n}`;
    saved!.pending![k] = s; saved!.tried = now(); save();
    if (s.change === "added") await count(id, 1);
    else if (s.cancel) await call("POST", "billing/meter_event_adjustments", { type: "cancel", event_name: event(), cancel: { identifier: id } }, `${id}-off`);
    else await count(`${id}-off`, -1);
    done(k, s);
  };

  const all = async (steps: [string, Step][]) => {
    const left = [...steps];
    let failed: unknown;
    await Promise.all(Array.from({ length: 5 }, async () => { for (let s = left.shift(); s && !failed; s = left.shift()) { try { await step(...s); } catch (e) { failed = e; } } }));
    if (failed) throw failed;
  };

  // Every charge counted since the meter was made, less those taken back.
  const total = async () => {
    const meter = `billing/meters/${saved!.meter}`, minute = 60, { created } = await call("GET", meter);
    const range = { customer: saved!.customer!, start_time: String(created - created % minute), end_time: String((Math.floor(now() / 1000 / minute) + 1) * minute) };
    return (await call("GET", `${meter}/event_summaries?${new URLSearchParams(range)}`)).data.reduce((sum: number, row: any) => sum + row.aggregated_value, 0);
  };

  // Stripe remembers an id for a day. Until then an unanswered step is sent again under the same id.
  // After that Stripe's own total says how many were counted. Each is worth one, and all go the same way.
  const finish = async () => {
    const fresh = ([, s]: [string, Step]) => now() - s.at < 23 * HOUR, open = Object.entries(saved!.pending!);
    await all(open.filter(fresh));
    const old = open.filter((o) => !fresh(o));
    if (!old.length) return;
    if (now() - saved!.tried! < HOUR) throw new Error("Stripe is still adding up the last charges, so nothing more was sent. Try again in an hour");
    const change = old[0][1].change, known = Object.values(saved!.sent).filter((s) => s.on).length;
    const counted = (await total() - known) * (change === "added" ? 1 : -1);
    if (counted < 0 || counted > old.length) throw new Error("Stripe's total does not match the charges sent, so nothing more was sent");
    old.slice(0, counted).forEach(([k, s]) => done(k, s));
    await all(old.slice(counted).map(([k, s]) => [k, { n: s.n + 1, at: now(), change }]));
  };

  const send = (earned: () => string[], only?: string) => queue(async () => {
    if (!ready() || saved!.off) throw new Error("Stripe is not connected");
    const { sent } = saved!;
    // Connections made before the log was kept start with what they sent.
    saved!.log ??= Object.entries(sent).map(([key, s]) => ({ at: s.at, key, change: "added" as const }));
    saved!.pending ??= {};
    await finish();
    const [add, remove] = Object.values(todo(earned())).map((keys) => keys.filter((k) => !only || k === only));
    await all(add.map((k) => [k, { n: (sent[k]?.n ?? 0) + 1, at: now(), change: "added" }]));
    // Stripe cancels a charge only in its first 24 hours. After that, taking one away corrects the total.
    await all(remove.map((k) => [k, { n: sent[k].n, at: now(), change: "removed", cancel: now() - sent[k].at < 23 * HOUR }]));
    saved!.synced = now(); save();
  });

  // What Stripe itself says the next bill is, not what was sent to it.
  const bill = async () => (await call("POST", "invoices/create_preview", { customer: saved!.customer, subscription: saved!.subscription })).total / 100;

  const status = (earned: string[]) => {
    const { add, remove } = todo(earned);
    let hasKey = false, problem = "";
    try { hasKey = Boolean(key()); } catch (e) { problem = (e as Error).message; }
    return { hasKey, problem, connected: ready() && hasKey && !saved!.off, add: add.length, remove: remove.length, sent: Object.keys(saved?.sent ?? {}).filter((k) => saved!.sent[k].on), synced: saved?.synced ?? Math.max(0, ...Object.values(saved?.sent ?? {}).map((s) => s.at)), log: (saved?.log ?? Object.entries(saved?.sent ?? {}).map(([key, s]) => ({ at: s.at, key, change: "added" }))).slice(-20).reverse(), price: saved?.price ?? null, link: ready() ? `https://dashboard.stripe.com/${saved!.account}/test/subscriptions/${saved!.subscription}` : "" };
  };
  return { connect, disconnect, send, bill, status, ready };
}
