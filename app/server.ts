import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { change, chats, fresh, judge, rules as pack, source, tested, validEdits, varied, verified, WAITS, type State } from "./product.ts";
import { stripe } from "./stripe.ts";

const PORT = Number(process.env.PORT ?? 4310);
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function saved(path: string) {
  const entries: Record<string, unknown> = existsSync(path) ? read(path) : {};
  return { entries, save() { mkdirSync("data", { recursive: true }); writeFileSync(`${path}.tmp`, JSON.stringify(entries, null, 2)); renameSync(`${path}.tmp`, path); } };
}

const product = saved(process.env.PRODUCT ?? "data/insurer-app.json");
Object.assign(product.entries, { ...fresh(), ...product.entries });
const state = () => product.entries as unknown as State;

const billing = stripe(process.env.STRIPE ?? "data/insurer-stripe.json");
const earned = () => judge(state().rules).filter((v) => (state().decided[v.key] ?? v.state) === "charge").map((v) => v.key);
const JOBS: Record<string, () => Promise<unknown>> = {
  "/stripe": async () => billing.status(earned()),
  "/stripe/connect": async () => { await billing.connect("Health insurer", state().price); return billing.status(earned()); },
  "/stripe/send": async () => { await billing.send(earned); return billing.status(earned()); },
  "/stripe/disconnect": async () => { await billing.disconnect(); return billing.status(earned()); },
  "/stripe/bill": async () => ({ bill: await billing.bill() }),
};

const FILES: Record<string, string> = { "/": "index.html", "/style.css": "style.css", "/app.js": "app.js", "/icons.js": "icons.js" };
const TYPES: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript" };

createServer((req, res) => {
  const json = (data: unknown) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  // Other websites open in the same browser must not be able to read or change what is saved here.
  if (req.headers.host !== `localhost:${PORT}` || (req.headers.origin && req.headers.origin !== `http://localhost:${PORT}`)) return res.writeHead(403).end();
  const url = req.url!, file = FILES[url];
  if (req.method === "GET") {
    if (file) return res.writeHead(200, { "Content-Type": `${TYPES[file.split(".")[1]]}; charset=utf-8` }).end(readFileSync(`app/${file}`));
    if (url === "/product") return json({ state: state(), rules: pack, waits: WAITS, source, tested, varied, verified, chats: chats.map((c) => ({ key: c.key, customer: c.customer, agent: c.agent, checked_at: c.checked_at, requests: c.found.requests, solved: c.solved })) });
    const chat = chats.find((c) => url === `/chat/${c.key}`);
    if (chat) return json(chat.turns);
  }
  if (JOBS[url] && req.method === (["/stripe", "/stripe/bill"].includes(url) ? "GET" : "POST")) {
    JOBS[url]().then(json, (e) => res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e.message })));
    return;
  }
  // One earned chat can be sent from its own page.
  const one = chats.find((c) => url === `/stripe/send/${c.key}`);
  if (one && req.method === "POST") {
    billing.send(earned, one.key).then(() => json(billing.status(earned())), (e) => res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e.message })));
    return;
  }
  if (req.method === "POST" && ["/change", "/try"].includes(url)) {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      try {
        const sent = JSON.parse(body);
        if (url === "/try") { if (!validEdits(sent)) throw new Error(); return json(judge(sent)); }
        // The price is part of the Stripe subscription once it exists.
        if (sent.type === "price" && billing.ready()) throw new Error();
        const next = change(state(), sent);
        Object.assign(product.entries, next);
        product.save();
        json(next);
      } catch { res.writeHead(400).end(); }
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, "localhost", () => console.log(`Open http://localhost:${PORT}`));
