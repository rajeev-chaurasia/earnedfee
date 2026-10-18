import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Chat } from "../src/types.ts";
import { change, chats, fresh, judge, rules as pack, source, tested, validEdits, varied, WAITS, type State } from "./product.ts";
import { stripe } from "./stripe.ts";

const PORT = Number(process.env.PORT ?? 4310);
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function saved(path: string) {
  const entries: Record<string, unknown> = existsSync(path) ? read(path) : {};
  return { entries, save() { mkdirSync("data", { recursive: true }); writeFileSync(`${path}.tmp`, JSON.stringify(entries, null, 2)); renameSync(`${path}.tmp`, path); } };
}

// The page gets a plain number for each chat. Ids name the agent and task, which could sway the person.
// They are not in the repository, so labelling is empty in a fresh copy.
const local = existsSync("data/bank.json"), rules = local ? read("data/bank-rules.json") : {}, needed = local ? read("data/bank-needed.json") : {};
const toLabel = (local ? read("data/bank.json") as Chat[] : []).map((c, i) => ({ key: String(i + 1), turns: c.turns, rules: needed[c.task].filter((d: string) => rules[d]) }));
const labels = saved(process.env.LABELS ?? "data/bank-labels.json");

const product = saved(process.env.PRODUCT ?? "data/insurer-app.json");
if (!Object.keys(product.entries).length) Object.assign(product.entries, fresh());
const state = () => product.entries as unknown as State;

const billing = stripe(process.env.STRIPE ?? "data/insurer-stripe.json");
const earned = () => judge(state().rules).filter((v) => (state().decided[v.key] ?? v.state) === "charge").map((v) => v.key);
const JOBS: Record<string, () => Promise<unknown>> = {
  "/stripe": async () => billing.status(earned()),
  "/stripe/connect": async () => { await billing.connect("Health insurer", state().price); return billing.status(earned()); },
  "/stripe/send": async () => { await billing.send(earned); return billing.status(earned()); },
  "/stripe/bill": async () => ({ bill: await billing.bill() }),
};

const FILES: Record<string, string> = { "/": "index.html", "/style.css": "style.css", "/app.js": "app.js" };
const TYPES: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript" };

createServer((req, res) => {
  const json = (data: unknown) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  // Other websites open in the same browser must not be able to read or change what is saved here.
  if (req.headers.host !== `localhost:${PORT}` || (req.headers.origin && req.headers.origin !== `http://localhost:${PORT}`)) return res.writeHead(403).end();
  const url = req.url!, file = FILES[url];
  if (req.method === "GET") {
    if (file) return res.writeHead(200, { "Content-Type": `${TYPES[file.split(".")[1]]}; charset=utf-8` }).end(readFileSync(`app/${file}`));
    if (url === "/data") return json({ chats: toLabel, rules, labels: labels.entries });
    if (url === "/product") return json({ state: state(), rules: pack, waits: WAITS, source, tested, varied, chats: chats.map((c) => ({ key: c.key, requests: c.found.requests, solved: c.solved })) });
    const chat = chats.find((c) => url === `/chat/${c.key}`);
    // The sample customers are simulated, so the page shows the records and leaves their words out.
    if (chat) return json(chat.turns.filter((t) => t.who === "action" || t.who === "result"));
  }
  if (JOBS[url] && req.method === (["/stripe", "/stripe/bill"].includes(url) ? "GET" : "POST")) {
    JOBS[url]().then(json, (e) => res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e.message })));
    return;
  }
  if (req.method === "POST" && ["/label", "/change", "/try"].includes(url)) {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      try {
        const sent = JSON.parse(body);
        if (url === "/try") { if (!validEdits(sent)) throw new Error(); return json(judge(sent)); }
        if (url === "/change") {
          // The price is part of the Stripe subscription once it exists.
          if (sent.type === "price" && billing.ready()) throw new Error();
          const next = change(state(), sent);
          Object.assign(product.entries, next);
          product.save();
          return json(next);
        }
        const { key, answer, note } = sent;
        if (!toLabel.some((c) => c.key === key) || !["solved", "not solved", "unclear"].includes(answer)) throw new Error();
        labels.entries[key] = { answer, note: String(note ?? ""), at: new Date().toISOString() };
        labels.save();
        res.writeHead(204).end();
      } catch { res.writeHead(400).end(); }
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, "localhost", () => console.log(`Open http://localhost:${PORT}`));
