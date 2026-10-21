import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readKey, stripe } from "../app/stripe.ts";

// A stand-in for Stripe that keeps the documented rules: unique event ids, repeatable requests, cancelling by id.
function fake() {
  const events = new Map<string, number>(), seen = new Map<string, any>(), made: string[] = [];
  let id = 0;
  const f = { events, made, loseAnswer: false, live: false, account: "acct_1", http: (async (url: string, { method, headers, body }: any) => {
    const path = url.split("/v1/")[1], p = new URLSearchParams(body), once = headers["Idempotency-Key"];
    const answer = (data: object, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => ({ livemode: f.live, ...data }) });
    if (method === "GET") return answer({ id: f.account });
    if (path === "invoices/create_preview") return answer({ total: 99 * Math.max(0, [...events.values()].reduce((a, b) => a + b, 0)) });
    if (once && seen.has(once)) return answer(seen.get(once));
    let data: any = { id: `${path}_${++id}` };
    if (path === "billing/meter_events") {
      const k = p.get("identifier")!;
      if (events.has(k)) return answer({ error: { message: `An event already exists with identifier ${k}.` } }, false);
      events.set(k, Number(p.get("payload[value]")));
    } else if (path === "billing/meter_event_adjustments") events.set(p.get("cancel[identifier]")!, 0);
    else made.push(path);
    if (once) seen.set(once, data);
    if (f.loseAnswer) { f.loseAnswer = false; throw new Error("Connection lost"); }
    return answer(data);
  }) as unknown as typeof fetch };
  return f;
}
const file = () => join(mkdtempSync(join(tmpdir(), "earnedfee-")), "stripe.json");
const key = () => "sk_test_x";

test("only a test key is ever used", async () => {
  const env = file();
  assert.equal(readKey(env), "");
  writeFileSync(env, "STRIPE_KEY=sk_test_1\n"); assert.equal(readKey(env), "sk_test_1");
  writeFileSync(env, "STRIPE_KEY=sk_live_1\n"); assert.throws(() => readKey(env));
  const f = fake(); f.live = true;
  await assert.rejects(stripe(file(), { key, http: f.http }).connect("Store", 0.99), /live mode/);
});

test("the bill matches to the cent, and sending twice adds nothing", async () => {
  const f = fake(), path = file(), s = stripe(path, { key, http: f.http }), earned = Array.from({ length: 200 }, (_, i) => String(i + 1));
  await s.connect("Store", 0.99);
  await Promise.all([s.send(() => earned), s.send(() => earned)]);
  assert.equal(await s.bill(), 198);
  await stripe(path, { key, http: f.http }).send(() => earned);
  assert.equal(await s.bill(), 198);
  assert.deepEqual(f.made, ["customers", "billing/meters", "prices", "subscriptions"]);
});

test("a lost answer is sent again without charging or connecting twice", async () => {
  const f = fake(), s = stripe(file(), { key, http: f.http });
  f.loseAnswer = true;
  await assert.rejects(s.connect("Store", 0.99), /lost/);
  await s.connect("Store", 0.99);
  assert.equal(f.made.length, 4);
  f.loseAnswer = true;
  await assert.rejects(s.send(() => ["1", "2", "3"]), /lost/);
  await s.send(() => ["1", "2", "3"]);
  assert.equal(await s.bill(), 2.97);
});

test("a charge can be taken back and returned, before and after 24 hours", async () => {
  let time = 0;
  const f = fake(), s = stripe(file(), { key, http: f.http, now: () => time });
  await s.connect("Store", 0.99);
  await s.send(() => ["1", "2"]);
  await s.send(() => ["1"]);
  assert.equal(await s.bill(), 0.99);
  await s.send(() => ["1", "2"]);
  assert.equal(await s.bill(), 1.98);
  time = 3 * 24 * 60 * 60 * 1000;
  await s.send(() => ["2"]);
  assert.equal(await s.bill(), 0.99);
  assert.equal([...f.events.values()].filter((v) => v === -1).length, 1);
  await s.send(() => ["1", "2"]);
  assert.equal(await s.bill(), 1.98);
});

test("a key from another account cannot continue a half-made connection", async () => {
  const f = fake(), s = stripe(file(), { key, http: f.http });
  f.loseAnswer = true;
  await assert.rejects(s.connect("Store", 0.99));
  f.account = "acct_2";
  await assert.rejects(s.connect("Store", 0.99), /different/);
});

test("one chat can be sent alone, and nothing is sent while disconnected", async () => {
  const f = fake(), s = stripe(file(), { key, http: f.http }), all = () => ["1", "2", "3"];
  await s.connect("Store", 0.99);
  await s.send(all, "2");
  assert.equal(await s.bill(), 0.99);
  await s.send(all, "9");
  assert.equal(await s.bill(), 0.99);
  await s.disconnect();
  await assert.rejects(s.send(all), /not connected/);
  await s.connect("Store", 0.99);
  await s.send(all); await s.send(() => ["1", "3"]);
  assert.equal(await s.bill(), 1.98);
  assert.equal(f.made.length, 4);
  assert.deepEqual(s.status(all()).log.slice(0, 1).map((e) => [e.key, e.change]), [["2", "removed"]]);
});
