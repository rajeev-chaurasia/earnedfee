const screen = document.getElementById("screen");
const $ = (id) => document.getElementById(id);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const link = (href, cls, ...kids) => { const a = el("a", cls, ...kids); a.href = href; return a; };
const button = (cls, onclick, ...kids) => Object.assign(el("button", cls, ...kids), { onclick });
const fold = (title, ...kids) => { const d = el("details", "", el("summary", "", title)); d.append(...kids); return d; };
const words = (s) => s.replace(/_\d+$/, "").replaceAll("_", " ");
const sentence = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const parsed = (s) => { try { return JSON.parse(s); } catch { return null; } };
const load = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
const send = async (path, body) => { const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(path); };
const NOT_SAVED = "Not saved. Reopen the page and try again.";

/* Text */

// Bank codes such as keep_active read as words. Ids contain digits and are left alone.
function value(v) {
  if (v === true) return "Yes";
  if (v === false) return "No";
  if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return v.join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return /^[a-z]+(_[a-z]+)+$/.test(v) ? sentence(words(v)) : String(v);
}

const inline = (s) => s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? el("strong", "", part) : part));

// Covers only what the chats and rules contain: headings, lists, tables, bold and paragraphs.
function formatted(text) {
  const out = el("div", "md");
  let block = null, kind = "";
  const open = (k, make) => { if (kind !== k) { block = make(); kind = k; } return block; };
  for (const line of text.split("\n")) {
    const t = line.trim();
    const head = t.match(/^#{1,6}\s+(.*)/), item = t.match(/^([-*•]|\d+[.)])\s+(.*)/);
    if (!t) { if (kind !== "ul" && kind !== "ol") kind = ""; }
    else if (head) { out.append(el("h3", "", ...inline(head[1]))); kind = ""; }
    else if (item) {
      const k = /\d/.test(item[1]) ? "ol" : "ul";
      const list = open(k, () => { const l = el(k); if (k === "ol") l.start = parseInt(item[1]); out.append(l); return l; });
      list.append(el("li", "", ...inline(item[2])));
    } else if (t.startsWith("|")) {
      if (/^[|\s:-]+$/.test(t)) continue;
      const first = kind !== "table";
      const table = open("table", () => { const b = el("table"); out.append(el("div", "wide", b)); return b; });
      table.append(el("tr", "", ...t.replace(/^\||\|$/g, "").split("|").map((c) => el(first ? "th" : "td", "", ...inline(c.trim())))));
    } else {
      const fresh = kind !== "p";
      const p = open("p", () => { const q = el("p"); out.append(q); return q; });
      if (!fresh) p.append(el("br"));
      p.append(...inline(t));
    }
  }
  return out;
}

/* Pictures */

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const PATHS = {
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6",
  agent: "M5 8h14v11H5zM12 8V4M9.500 12.500v2M14.500 12.500v2",
  search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13M15.500 15.500 20 20",
  swap: "M4 8h14l-4-4M20 16H6l4 4",
  back: "M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3",
  cancel: "M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17M9 9l6 6M15 9l-6 6",
  pin: "M12 21s-6.500-6-6.500-11a6.500 6.500 0 0 1 13 0c0 5-6.500 11-6.500 11M12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600",
  card: "M3 6h18v12H3zM3 10h18M6.500 14.500h4",
  plane: "M21 4c-1-1-2.500-.5-3.500.5L14 8 5 5.500 3.500 7l7 4L7 14.500 4.500 14 3 15.500l3.500 2L8.500 21l1.500-1.500-.5-2.500L13 13.500l4 7 1.500-1.500L16 10l3.500-3.500C20.500 5.500 22 5 21 4",
  bag: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  money: "M12 3v18M16.500 7.500c-1-1.500-2.500-2-4.500-2-2.500 0-4.300 1.200-4.300 3.200 0 4.300 9 2.300 9 6.600 0 2-2 3.200-4.700 3.200-2.200 0-4-.7-5-2.500",
  paper: "M6 3h9l4 4v14H6zM9 11h7M9 15h7",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  pencil: "M4 20l1-4L16 5l3 3L8 19z",
  bubble: "M4 5h16v11H11l-4 4v-4H4z",
  records: "M5 6c0-1.700 3-3 7-3s7 1.300 7 3-3 3-7 3-7-1.300-7-3M5 6v12c0 1.700 3 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3 3 7 3s7-1.300 7-3",
  check: "M5 12.500l4.500 4.500L19 7.500",
  cross: "M6 6l12 12M18 6 6 18",
  calendar: "M4 6h16v14H4zM4 10h16M8 3.500v4M16 3.500v4",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
};
function icon(name) {
  const make = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const s = make("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" });
  s.append(make("path", { d: PATHS[name] }));
  return s;
}

const KINDS = [
  [/\b(cancel|close|deny)/, "cancel"], [/\b(exchange|swap|replace)/, "swap"], [/\b(return|refund)/, "back"], [/\b(address|shipping|deliver)/, "pin"],
  [/\b(flights?|cabin|reservations?|passengers?|bag|bags|baggages?)\b/, "plane"], [/\b(freeze|unfreeze|pin|fraud)\b/, "lock"], [/\b(dispute|report|apply|application|referral|file)\b/, "paper"],
  [/\b(appointments?|schedule|reschedule)\b/, "calendar"], [/\b(claims?|appeal)\b/, "paper"], [/\bproviders?\b/, "person"], [/\bsign(ed)? in\b/, "lock"],
  [/\b(credit limit|cards?)\b/, "card"], [/\b(credit|cash|pay|payment|paid|fee|transfer|balances?|deposit|rewards?|interest)\b/, "money"], [/\b(change|modify|update|switch)/, "pencil"],
];
// The first words say what is being done. The rest often names a refund or an address in passing.
function kind(text, other) {
  const t = text.toLowerCase(), find = (s) => KINDS.find(([pattern]) => pattern.test(s))?.[1];
  return icon(find(t.split(" ").slice(0, 5).join(" ")) ?? find(t) ?? other);
}

// One charge. It stands when paid, falls when removed and is a ring while it waits.
const glyph = (state) => el("i", `mk ${STATES[state][0]}`);

// Browsers stop drawing a covered window, so a timer sets the final amount and a half-counted total is never left behind.
function count(node, ms, during, after) {
  const start = performance.now(), run = (node.run = {});
  const tick = (now) => {
    if (node.run !== run || !node.isConnected) return;
    node.textContent = during(Math.max(0, now - start));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  setTimeout(() => { if (node.run === run) { node.run = null; after(); } }, ms);
}

async function swap(...nodes) {
  if (calm.matches || !document.startViewTransition || !screen.firstChild) return screen.replaceChildren(...nodes);
  const change = document.startViewTransition(() => screen.replaceChildren(...nodes));
  change.ready.catch(() => {});
  // A covered window holds the change back for seconds, so give up on the motion and show the page.
  const late = setTimeout(() => change.skipTransition(), 300);
  await change.updateCallbackDone;
  clearTimeout(late);
}

/* A chat beside its records */

const LOOKUP = /^(sign_(in|out)$|check_(username|provider|claim)$|get|list|lookup|find|search|calculate|unlock|log_verification|shell$|KB_search$)/;
function describe(action) {
  const byCustomer = action.name.startsWith("customer_device:");
  let name = action.name.replace("customer_device:", ""), input = action.input;
  const inner = input.agent_tool_name ?? input.discoverable_tool_name;
  if (inner) {
    input = typeof input.arguments === "string" ? parsed(input.arguments) ?? { details: input.arguments } : input.arguments ?? {};
    if (name.startsWith("give_")) name = `offer: ${inner}`;
    else if (name.startsWith("unlock_")) name = `unlock ${inner}`;
    else name = inner;
  }
  return { n: action.n, name, input, byCustomer, lookup: LOOKUP.test(name) };
}

const at = (node, ...turns) => { node.dataset.n = turns.filter(Boolean).join(" "); return node; };

function done({ n, name, input, byCustomer }, result) {
  const title = `${byCustomer ? "Customer: " : ""}${words(name)}`;
  const box = fold(sentence(title), el("dl", "", ...Object.entries(input).flatMap(([k, v]) => [el("dt", "", sentence(words(k))), el("dd", "", value(v))])), ...(result ? [parsed(result.text) instanceof Object ? fold("Full record", el("div", "raw", result.text)) : el("div", "raw", result.text)] : []));
  box.className = result?.error ? "act failed" : "act";
  box.firstChild.prepend(kind(words(name), "pencil"));
  box.firstChild.append(result?.error ? el("em", "", "Failed") : "");
  return at(box, n, result?.n);
}

function lookups(group) {
  const d = fold(String(group.length), ...group.map(([a, r]) => at(el("div", "", el("h3", "", sentence(words(a.name))), el("p", "", Object.values(a.input).map(value).join(", ")), el("div", "raw", r?.text ?? "")), a.n, r?.n)));
  d.className = "look";
  d.firstChild.prepend(icon("search"));
  d.firstChild.setAttribute("aria-label", plural(group.length, "look-up"));
  return d;
}

function records(steps) {
  const cell = el("div", "record");
  let group = [];
  const flush = () => { if (group.length) cell.append(lookups(group)); group = []; };
  for (const [a, r] of steps) {
    if (a.lookup) group.push([a, r]);
    else { flush(); cell.append(done(a, r)); }
  }
  flush();
  return cell;
}

function message(t) {
  // Some agents wrap their reply in JSON.
  const box = at(el("article", `said ${t.who}`, icon(t.who === "customer" ? "person" : "agent"), formatted(parsed(t.text)?.message ?? t.text)), t.n);
  box.setAttribute("aria-label", t.who === "customer" ? "Customer" : "AI agent");
  const more = button("link", () => { more.textContent = box.classList.toggle("open") ? "Less" : "More"; hold(); }, "More");
  more.hidden = true;
  box.append(more);
  return box;
}

// Records sit beside the message that came after them, so a claim can be read next to its proof.
function talk(turns) {
  const box = el("div"), pairs = [];
  box.id = "talk"; box.tabIndex = 0; box.setAttribute("aria-label", "Chat and records");
  let steps = [], waiting = [];
  const pair = (...cells) => pairs.push(el("div", "pair", ...cells, ...(steps.length ? [records(steps)] : [])));
  for (const t of turns) {
    if (t.who === "action") { const s = [describe(t), null]; steps.push(s); waiting.push(s); }
    else if (t.who === "result") { const s = waiting.shift(); if (s) s[1] = t; }
    else { pair(message(t)); steps = []; waiting = []; }
  }
  if (steps.length) pair();
  // Opening a record changes how tall its cell is.
  box.addEventListener("toggle", hold, true);
  box.append(...pairs);
  return box;
}

// The whole chat as one line: talk above, records below. Squares are things that were done.
function strip(turns) {
  const marks = turns.filter((t) => t.who !== "result").map((t, i) => {
    const a = t.who === "action" ? describe(t) : null;
    const m = at(button(a ? (a.lookup ? "peek" : "deed") : t.who, () => { stop(); show(m, true); }), t.n);
    m.style.setProperty("--i", i);
    m.setAttribute("aria-label", a ? sentence(words(a.name)) : t.who === "customer" ? "Customer" : "AI agent");
    m.title = m.getAttribute("aria-label");
    if (!a || a.lookup) m.tabIndex = -1;
    return m;
  });
  const show = (m, open) => reveal($("talk").querySelector(`[data-n~="${m.dataset.n}"]`), open);
  const stops = marks.filter((m) => !m.classList.contains("peek"));
  let timer = 0, next = 0;
  const player = button("player", () => (timer ? stop() : start()), icon("play"), "Play");
  const label = (name, text) => player.replaceChildren(icon(name), text);
  const stop = () => { clearInterval(timer); timer = 0; label("play", "Play"); };
  const step = () => { if (!player.isConnected || next >= stops.length) { stop(); next = 0; return; } show(stops[next++]); };
  const start = () => { label("pause", "Pause"); timer = setInterval(step, Math.min(900, Math.max(300, 15000 / stops.length))); step(); };
  const full = button("link", () => {
    const on = $("talk").classList.toggle("full");
    full.textContent = on ? "Less text" : "Full text";
    for (const d of $("talk").querySelectorAll(".act")) d.open = on;
    hold();
  }, "Full text");
  return el("div", "strip", player, el("div", "line", ...marks), ...(marks.some((m) => m.className === "deed") ? [] : [el("b", "no", "Nothing done")]), full);
}

// The shorter side stays in view while the longer one scrolls. A cell taller than the window is held by its end, so all of it can be read.
function hold() {
  const box = $("talk");
  box.classList.add("hold");
  for (const cell of box.querySelectorAll(".said")) if (!cell.classList.contains("open") && !box.classList.contains("full")) { const text = cell.querySelector(".md"); cell.lastChild.hidden = text.scrollHeight <= text.clientHeight + 2; }
  for (const cell of box.querySelectorAll(".said,.record")) cell.style.top = `${Math.min(8, box.clientHeight - cell.offsetHeight)}px`;
}

function reveal(node, open) {
  const box = $("talk");
  for (const old of screen.querySelectorAll(".now")) old.classList.remove("now");
  node.classList.add("now");
  for (const n of node.dataset.n.split(" ")) screen.querySelector(`.line [data-n="${n}"]`)?.classList.add("now");
  const inside = node.closest(".record>details");
  if (inside && (open || inside !== node)) inside.open = true;
  // Held cells report where they are held, not where they belong.
  box.classList.remove("hold");
  const scroller = getComputedStyle(box).overflowY === "auto" ? box : document.scrollingElement;
  const by = node.getBoundingClientRect().top - (scroller === box ? box.getBoundingClientRect().top + 24 : 130);
  hold();
  scroller.scrollBy({ top: by, behavior: calm.matches ? "instant" : "smooth" });
}

function dock(question, options, choose, back, next) {
  const answers = el("div", "answers", ...options.map(([id, cls, text], i) => {
    const b = button(cls, () => choose(id), text, el("small", "", String(i + 1)));
    b.dataset.a = id;
    return b;
  }));
  answers.setAttribute("role", "group"); answers.setAttribute("aria-label", "Your answer");
  const state = el("span"), b = button("", back, "Back"), n = button("", next, "Next");
  state.id = "state"; state.setAttribute("role", "status"); b.id = "back"; n.id = "next"; b.disabled = !back; n.disabled = !next;
  return el("footer", "dock", question, answers, el("div", "move", state, b, n));
}
const press = (id) => { for (const b of document.querySelectorAll("[data-a]")) b.setAttribute("aria-pressed", String(b.dataset.a === id)); };
const say = (text, bad = false) => { $("state").textContent = text; $("state").classList.toggle("bad", bad); };

/* The product */

const STATES = { charge: ["yes", "Earned"], skip: ["no", "Blocked"], ask: ["ask", "To decide"] };
const LINKS = { chats: ["bubble", "Support chats", "What was said and done"], records: ["records", "Company records", "What really changed"], stripe: ["card", "Stripe", "Gets earned charges only"] };
const MODES = { stop: "Don't charge", ask: "Ask me", off: "Ignore" };
const TABS = [["charges", "Charges"], ["decide", "To decide"], ["rules", "Rules"], ["connections", "Connections"]];
const OUTCOMES = { done: ["yes", "Done", "check"], correctly_refused: ["yes", "Rightly refused", "shield"], not_done: ["no", "Never done", "cross"], wrong: ["no", "Done wrong", "cross"], cannot_tell: ["ask", "Not clear", "search"] };
const ORDER = ["ask", "skip", "charge"];
let shop = null, filter = "all", query = "", queue = [];
const cache = new Map();
const cents = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const post = async (path, body) => { const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(path); return r.json(); };
const tryRules = async (edits) => { const k = JSON.stringify(edits); if (!cache.has(k)) cache.set(k, await post("/try", edits)); return cache.get(k); };
const visit = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
const tally = (list, s) => list.filter((v) => v.state === s).length;
async function change(type, value) {
  try { shop.state = await post("/change", { type, value }); return true; } catch { alertBar("Not saved. Reload the page and try again."); return false; }
}
function alertBar(text) { document.querySelector(".alert")?.remove(); const p = el("p", "alert", text); p.setAttribute("role", "alert"); screen.prepend(p); }
async function money(path, method = "GET") {
  const r = await fetch(`/stripe${path}`, { method }), data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
// Runs a Stripe job from a button and says plainly when Stripe refuses it.
const pressed = (b, path, then) => async () => {
  b.disabled = true;
  try { await money(path, "POST"); then(); } catch (e) { b.disabled = false; alertBar(`Stripe: ${e.message}`); }
};
const judged = async () => (await tryRules(shop.state.rules)).map((v) => ({ ...v, state: shop.state.decided[v.key] ?? v.state, why: shop.state.decided[v.key] ? "Decided by you" : sentence(v.why) }));

const glue = (r, limit) => {
  const [before, after] = r.text.split("{limit}");
  if (after === undefined) return [r.text];
  const money = /^[$€£]$/.test(r.unit);
  return [before.trim(), " ", limit(money ? r.unit : ""), " ", `${money ? "" : `${r.unit} `}${after}`.trim()];
};
const ruleLine = (r, edits) => glue(r, (sign) => sign + edits[r.id].limit.toLocaleString("en-US")).join("").replace(/\s+/g, " ").replace(/ (?=[.,%])/g, "");

function stripeSide(pay) {
  if (pay.connected) { const a = link(pay.link, "link", "Open in Stripe"); a.target = "_blank"; a.rel = "noopener"; return [el("p", "soft", "Test mode, no real money"), a]; }
  if (pay.problem) return [el("p", "err", pay.problem)];
  if (!pay.hasKey) return [el("p", "soft", "Needs your test key")];
  const b = button("go", null, "Connect");
  b.onclick = pressed(b, "/connect", () => route());
  return [b];
}
function flow(pay) {
  const box = (id) => {
    const [pic, name, what] = LINKS[id], on = id !== "stripe" || pay.connected, b = el("div", "box", icon(pic), el("h2", "", name), el("p", "soft", what), el("p", on ? "yes" : "soft", on ? "Connected" : "Not connected yet"));
    if (id === "stripe") b.append(...stripeSide(pay));
    b.dataset.on = on;
    return b;
  };
  return el("div", "flow", el("div", "src", box("chats"), box("records")), el("div", "wire", el("i")), el("div", "gate", glyph("charge"), "EarnedFee"), el("div", pay.connected ? "wire" : "wire wait", el("i")), el("div", "src", box("stripe")));
}

// The list edits its own copy. Nothing is kept until the caller saves it.
function ruleList(edits, changed) {
  const wrong = new Set();
  const rows = shop.rules.map((r) => {
    const err = el("p", "err");
    err.setAttribute("role", "status");
    const text = el("p", "", ...glue(r, (sign) => {
      const input = Object.assign(el("input", "text"), { value: sign + edits[r.id].limit.toLocaleString("en-US"), inputMode: "numeric" });
      input.setAttribute("aria-label", `Limit: ${ruleLine(r, edits)}`);
      input.oninput = () => {
        const t = input.value.replace(/[$€£,\s]/g, ""), ok = /^[1-9]\d{0,8}$/.test(t);
        input.setAttribute("aria-invalid", String(!ok)); err.textContent = ok ? "" : "Enter a whole number above 0";
        if (ok) { edits[r.id].limit = Number(t); wrong.delete(r.id); } else wrong.add(r.id);
        changed(wrong.size === 0);
      };
      return input;
    }));
    const pick = el("select", "", ...Object.entries(MODES).map(([v, t]) => new Option(t, v, false, v === edits[r.id].mode)));
    pick.setAttribute("aria-label", `If broken: ${ruleLine(r, edits)}`);
    const row = el("div", `rule ${edits[r.id].mode}`, el("div", "", /transfer/i.test(r.applies) ? icon("person") : kind(r.applies, "shield"), text, pick), err, fold("Where this comes from", el("q", "", r.quote), ...(shop.varied[r.id] ? [el("p", "soft", `${plural(shop.varied[r.id], "chat")} came with a different limit, and kept it.`)] : [])));
    pick.onchange = () => { edits[r.id].mode = pick.value; row.className = `rule ${pick.value}`; changed(wrong.size === 0); };
    return row;
  });
  return el("div", "rules", ...rows);
}

function settings(pay) {
  const cost = Object.assign(el("input", "text"), { value: cents(shop.state.price), inputMode: "decimal" }), err = el("span", "err"), when = el("div", "when");
  const pick = el("select", "", ...shop.waits.map((t) => new Option(t, t, false, t === shop.state.wait)));
  err.setAttribute("role", "status");
  if (pay.connected) { cost.disabled = true; err.className = "soft"; err.textContent = "Fixed once Stripe is connected"; }
  const draw = () => when.replaceChildren(el("span", "", icon("bubble"), "Last reply"), el("i", "", shop.state.wait), el("span", "", glyph("charge"), "Checked"), el("i", "", "If earned"), el("span", "", icon("card"), cents(shop.state.price)));
  cost.oninput = () => { const t = cost.value.replace(/[$\s]/g, ""), ok = /^\d{1,4}(\.\d{1,2})?$/.test(t) && Number(t) > 0; cost.setAttribute("aria-invalid", String(!ok)); err.textContent = ok ? "" : "Enter a price, such as 0.99"; };
  cost.onchange = async () => { if (!err.textContent && await change("price", Number(cost.value.replace(/[$\s]/g, "")))) draw(); };
  pick.onchange = async () => { if (await change("wait", pick.value)) draw(); };
  draw();
  return el("div", "", el("div", "set", el("label", "", "Price per solved chat", cost, err), el("label", "", "Check after no reply for", pick)), when);
}

// Every chat as one mark. The unpaid ones fall as a line crosses them.
function field(list) {
  const box = el("div", "marks", ...list.map((v) => { const g = glyph(v.state); g.dataset.s = v.state; return g; }));
  const wrap = el("div", "field", box);
  wrap.setAttribute("aria-hidden", "true");
  return wrap;
}
function sweep(wrap, total, list, price) {
  const earned = tally(list, "charge") * price;
  if (calm.matches) return;
  const falls = [], wide = wrap.getBoundingClientRect();
  for (const m of wrap.querySelectorAll(".mk")) {
    const d = ((m.getBoundingClientRect().left - wide.left) / wide.width) * 2200 + 500;
    m.style.setProperty("--d", `${d}ms`);
    if (m.dataset.s !== "charge") falls.push(d + 200);
  }
  wrap.classList.add("checking");
  count(total, 3000, (t) => cents((list.length - falls.filter((d) => d <= t).length) * price), () => { total.textContent = cents(earned); wrap.classList.remove("checking"); });
}
function results(list, price) {
  const total = el("b", "", cents(tally(list, "charge") * price)), wrap = field(list), rows = el("ul", "rows");
  const keys = el("div", "keys", ...Object.entries(STATES).map(([s, [, name]]) => {
    const b = button("", () => { filter = filter === s ? "all" : s; fill(); }, glyph(s), el("b", "", String(tally(list, s))), name);
    b.dataset.k = s;
    return b;
  }));
  keys.setAttribute("role", "group"); keys.setAttribute("aria-label", "Show only");
  const search = Object.assign(el("input"), { type: "search", placeholder: "Search", value: query });
  search.setAttribute("aria-label", "Search charges");
  const fill = () => {
    query = search.value;
    const q = query.trim().toLowerCase();
    for (const b of keys.children) b.setAttribute("aria-pressed", String(b.dataset.k === filter));
    const hit = (v) => filter === "all" || (filter === "wrong" ? shop.tested.wrong.includes(v.key) : v.state === filter);
    if (filter === "all" || filter === "wrong") delete wrap.dataset.only; else wrap.dataset.only = filter;
    const shown = [...list].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).filter((v) => hit(v) && `${asked(v.key).map((r) => r.request).join(" ")} ${v.why}`.toLowerCase().includes(q));
    queue = shown.map((v) => v.key);
    rows.replaceChildren(...(shown.length ? shown.map((v) => row(v, price)) : [el("li", "none", q ? "No match." : "Nothing here.")]));
  };
  search.oninput = fill;
  fill();
  return { total, wrap, rows, fill, nodes: [el("div", "sumline", total, el("s", "", cents(list.length * price)), keys), wrap, el("div", "seek", search), rows] };
}
const asked = (key) => shop.chats[key - 1].requests;
function row(v, price) {
  const all = asked(v.key), first = all.find((r) => ["not_done", "wrong"].includes(r.outcome)) ?? all[0], more = all.slice(1), [tone, name] = STATES[v.state];
  const a = link(`#chat/${v.key}`, "", glyph(v.state), kind(first?.request ?? "", "bubble"), el("span", "what", el("b", "", sentence(first?.request ?? "No request found")), el("small", v.state === "charge" ? "soft" : tone, more.length ? `${v.why.replace(/\.$/, "")}, ${plural(more.length, "more request")}` : v.why)), el("span", `state ${tone}`, name), el("span", "sum", cents(v.state === "charge" ? price : 0)));
  return el("li", "", a);
}

let edits = null, played = false;
const day = (...kids) => screen.replaceChildren(el("div", "day", ...kids));
// Stripe adds up usage a little after it arrives, so its own total is asked for until it agrees.
async function payBar(bar, due) {
  const pay = await money("");
  if (!pay.connected) return bar.replaceChildren(icon("card"), el("span", "", "Not sent to Stripe"), link("#connections", "link", "Connect Stripe"));
  if (pay.add || pay.remove) {
    const b = button("go", null, pay.sent ? "Update Stripe" : "Send to Stripe");
    b.onclick = pressed(b, "/send", () => payBar(bar, due));
    return bar.replaceChildren(icon("card"), el("span", "", [pay.add && `${plural(pay.add, "charge")} to add`, pay.remove && `${plural(pay.remove, "charge")} to take off`].filter(Boolean).join(", ")), b);
  }
  bar.replaceChildren(icon("card"), el("span", "", `${plural(pay.sent, "charge")} sent. Stripe is adding them up.`));
  for (let i = 0; i < 60 && bar.isConnected; i++) {
    const { bill } = await money("/bill").catch(() => ({}));
    if (bill !== undefined && Math.abs(bill - due) < 0.005) {
      const a = link(pay.link, "link", "Open in Stripe");
      a.target = "_blank"; a.rel = "noopener";
      return bar.replaceChildren(icon("check"), el("b", "", `Stripe's bill: ${cents(bill)}`), el("span", "soft", "Matches. Test mode"), a);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (bar.isConnected) bar.replaceChildren(icon("card"), el("span", "ask", "Stripe's total does not match yet. Open this page again in a few minutes."));
}
async function charges() {
  const list = await judged(), { price } = shop.state, r = results(list, price);
  const bar = el("div", "pay"), { tested } = shop;
  // The checker missed its own limit on these chats, so the page says so before anything else can be read from the total.
  const see = button("link", () => { filter = filter === "wrong" ? "all" : "wrong"; r.fill(); name(); }), name = () => { see.textContent = filter === "wrong" ? "Show all" : `See the ${tested.wrong.length}`; };
  name();
  const miss = el("p", "miss", el("b", "", `${tested.wrong.length} of ${tested.charged} charges were wrong`), ` when we tested these chats: ${(100 * tested.wrong.length / tested.charged).toFixed(1)}%. Our limit is ${tested.limit * 100}%, so it missed.`, see);
  day(el("div", "head", el("h1", "", "Health insurer"), el("span", "soft", "This month")), miss, bar, ...r.nodes);
  payBar(bar, tally(list, "charge") * price);
  if (!played) sweep(r.wrap, r.total, list, price);
  played = true;
}
const checks = (v) => el("ul", "checks", ...v.proof.map((p) => {
  const r = shop.rules.find((x) => x.id === p.id), [pic, tone] = { met: ["check", "yes"], broken: ["cross", "no"], cannot_tell: ["search", "ask"] }[p.result], text = ruleLine(r, { [r.id]: p });
  return el("li", "", icon(pic), el("span", "", text, ...(p.result !== "met" && p.note !== text ? [el("small", tone, p.note)] : [])));
}).map((li, i) => { li.firstChild.classList.add({ met: "yes", broken: "no", cannot_tell: "ask" }[v.proof[i].result]); return li; }));
const requests = (key) => el("ul", "wants", ...asked(key).map((r) => { const [tone, name, pic] = OUTCOMES[r.outcome]; return el("li", tone, icon(pic), el("span", "", sentence(r.request)), el("b", "", name)); }));
const answer = async (key, a) => { if (await change("decide", { key, answer: a })) route(); };

async function decideScreen() {
  const open = (await judged()).filter((v) => v.state === "ask"), { price } = shop.state;
  queue = open.map((v) => v.key);
  day(el("h1", "", open.length ? "Were these earned?" : "Nothing to decide"), ...(open.length ? [] : [el("p", "soft", "Chats a rule can't settle will wait here.")]), ...open.map((v) => el("section", "decide",
    el("div", "head", glyph("ask"), el("h2", "", v.why), link(`#chat/${v.key}`, "link", "See the records")), el("div", "proof", requests(v.key), checks(v)),
    el("div", "pair2", button("go", () => answer(v.key, "charge"), `Earned, ${cents(price)}`), button("quiet", () => answer(v.key, "skip"), "Not earned")))));
}

async function chatScreen(key) {
  const base = await judged(), v = base.find((x) => x.key === key), turns = await load(`/chat/${key}`);
  if (location.hash !== `#chat/${key}`) return;
  const list = queue.includes(key) ? queue : base.map((x) => x.key), i = list.indexOf(key), [tone, name] = STATES[v.state], { price } = shop.state;
  const steps = [], waiting = [];
  for (const t of turns) { if (t.who === "action") { const s = [describe(t), null]; steps.push(s); waiting.push(s); } else { const s = waiting.shift(); if (s) s[1] = t; } }
  const proof = records(steps), made = steps.some(([a, r]) => !a.lookup && !r?.error);
  for (const s of proof.querySelectorAll(".look>summary")) s.append(s.textContent === "1" ? " look-up" : " look-ups");
  proof.prepend(el("p", made ? "yes" : "no", made ? "Changes were recorded" : "No change was recorded"));
  const step = (n, text) => Object.assign(button("quiet", () => visit(`#chat/${list[n]}`), text), { disabled: !list[n] });
  day(el("div", "head", link("#charges", "link", "Back"), el("span", "soft", `${i + 1} of ${list.length}`), el("span", "pair2", step(i - 1, "Previous"), step(i + 1, "Next"))),
    el("div", "verdict", glyph(v.state), el("h1", tone, name), el("span", "sum", cents(v.state === "charge" ? price : 0)), el("p", "soft", v.why)),
    ...(v.state !== "ask" && (v.state === "charge") !== shop.chats[key - 1].solved ? [el("p", "miss", el("b", "", v.state === "charge" ? "This charge was wrong." : "This should have been charged."), ` The answer that came with this chat says it was ${v.state === "charge" ? "not " : ""}solved.`)] : []),
    el("div", "pair2", ...(v.state === "charge" ? [] : [button("quiet", () => answer(key, "charge"), "Mark as earned")]), ...(v.state === "skip" ? [] : [button("quiet", () => answer(key, "skip"), "Mark as not earned")]), ...(shop.state.decided[key] ? [button("link", () => answer(key, null), "Undo")] : [])),
    el("div", "proof", el("section", "", el("h2", "", "Asked for"), requests(key), el("h2", "", "Rules"), checks(v)), el("section", "", el("h2", "", "Company records"), proof)));
}

async function rulesScreen(said = "") {
  const saved = shop.state.rules, bar = el("div", "publish"), side = el("section");
  edits = structuredClone(saved);
  let turn = 0;
  const changed = async (ok) => {
    const mine = ++turn, same = JSON.stringify(edits) === JSON.stringify(saved);
    bar.replaceChildren(...(!ok ? [el("span", "err", "Fix the limit first")] : same ? (said ? [el("span", "yes", said)] : []) : [button("link", () => rulesScreen(), "Undo"), button("go", async () => { if (await change("rules", edits)) route("Saved"); }, "Save rules")]));
    if (!ok) return;
    const [before, now] = await Promise.all([tryRules(saved), tryRules(structuredClone(edits))]);
    if (mine !== turn) return;
    // A person's own decision stands, whatever the rules say.
    const moved = now.filter((v, i) => v.state !== before[i].state && !shop.state.decided[v.key]), { price } = shop.state, final = (list) => list.map((v) => ({ ...v, state: shop.state.decided[v.key] ?? v.state }));
    side.replaceChildren(el("div", "head", el("h2", "", "This month"), el("span", moved.length ? "ask" : "soft", moved.length ? `${moved.length} would change` : "No change")),
      el("div", "sumline", el("b", "", cents(tally(final(now), "charge") * price)), ...(moved.length ? [el("s", "", cents(tally(final(before), "charge") * price))] : [])), field(final(now)), el("ul", "rows", ...moved.map((v) => row(v, price))));
  };
  screen.replaceChildren(el("div", "split", el("section", "", el("div", "head", el("h1", "", "Rules")), ruleList(edits, changed), bar), side));
  changed(true);
}
function credit() {
  const { name, authors, link: from, licence, licence_link } = shop.source;
  return el("p", "soft credit", "Sample chats: ", link(from, "link", name), ` by ${authors}, `, link(licence_link, "link", licence), ". The customers are simulated. Shortened, renamed and checked by EarnedFee.");
}
async function connections() {
  const pay = await money("");
  day(el("h1", "", "Connections"), flow(pay), settings(pay), credit());
}

/* Label: the person answers without seeing any verdict */

let work = null, place = -1, rulesOpen = false;
const drafts = {};

async function labelScreen(moved) {
  work ??= await load("/data");
  if (location.hash !== "#label") return;
  const { chats, rules, labels } = work;
  if (place < 0) place = Math.max(0, chats.findIndex((c) => !labels[c.key]));
  const c = chats[place], saved = labels[c.key];
  const go = (to) => (chats[to] ? () => { place = to; labelScreen(true); } : null);
  const ticks = el("div", "", ...chats.map((_, i) => Object.assign(el("i"), { title: `Chat ${i + 1}`, onclick: go(i) }))), number = el("span");
  ticks.id = "ticks"; ticks.setAttribute("aria-hidden", "true");
  const note = Object.assign(el("input"), { id: "note", placeholder: "Why? (optional)", autocomplete: "off", value: drafts[c.key] ?? saved?.note ?? "" });
  note.setAttribute("aria-label", "Why, optional");
  const find = Object.assign(el("input"), { id: "find", type: "search", placeholder: `Search all ${Object.keys(rules).length} rules` }), found = el("div");
  find.setAttribute("aria-label", "Search bank rules");
  const side = el("aside", "side", el("div", "find", find), found);
  side.hidden = !rulesOpen;
  const drawer = button("link", () => { rulesOpen = !rulesOpen; side.hidden = !rulesOpen; drawer.setAttribute("aria-expanded", String(rulesOpen)); hold(); }, `Bank rules (${c.rules.length})`);
  drawer.setAttribute("aria-expanded", String(rulesOpen));
  const show = () => {
    const n = Object.keys(labels).length;
    press(labels[c.key]?.answer);
    $("next").classList.toggle("ready", Boolean(labels[c.key]) && place < chats.length - 1);
    number.textContent = `${n} done`;
    // Shows which chats are done, never the answers, so a running total cannot sway the next one.
    [...ticks.children].forEach((tick, i) => { tick.className = i === place ? "now" : labels[chats[i].key] ? "done" : ""; });
  };
  const search = () => {
    const q = find.value.toLowerCase().trim();
    const hits = q.length < 3 ? c.rules.map((id) => rules[id]) : Object.values(rules).filter((r) => `${r.title} ${r.text}`.toLowerCase().includes(q)).slice(0, 40);
    found.replaceChildren(...(hits.length ? hits.map((r) => fold(r.title, formatted(r.text))) : [el("p", "none", "No match.")]));
  };
  const choose = async (answer) => {
    const entry = { answer, note: note.value.trim() };
    say("Saving");
    try {
      await send("/label", { key: c.key, ...entry });
      labels[c.key] = entry;
      if (note.isConnected) { show(); say("Saved"); }
    } catch { if ($("state")) say(note.isConnected ? NOT_SAVED : `Chat ${c.key} was not saved. Go back and choose again.`, true); }
  };
  note.oninput = () => { drafts[c.key] = note.value; };
  note.onchange = () => { if (labels[c.key]) choose(labels[c.key].answer); };
  find.oninput = search;
  const tests = el("ul", "tests", ...[["bubble", "Got what they asked for"], ["check", "Records show it"], ["shield", "Rules allow it"]].map(([pic, text]) => el("li", "", icon(pic), text)));
  const foot = dock(tests, [["solved", "yes", "Solved"], ["not solved", "no", "Not solved"], ["unclear", "ask", "Can't tell"]], choose, go(place - 1), go(place + 1));
  foot.insertBefore(note, foot.lastChild);
  const page = el("div", "one labelling", el("div", "bar", el("h1", "", `Chat ${place + 1} of ${chats.length}`), ticks, number, drawer), strip(c.turns), talk(c.turns), side, foot);
  if (moved) screen.replaceChildren(page); else await swap(page);
  hold(); search(); show();
  say(saved ? "Saved" : "");
  scrollTo(0, 0);
}

/* Moving around */

async function route(said) {
  const [name = "", id] = location.hash.replace(/^#\/?/, "").split("/"), nav = document.querySelector(".top nav");
  try {
    if (name === "label") { nav.replaceChildren(); await labelScreen(); }
    else {
      shop ??= await load("/product");
      const tab = TABS.some(([t]) => t === name) ? name : "charges", open = tally(await judged(), "ask");
      nav.replaceChildren(...TABS.map(([t, text]) => { const a = link(`#${t}`, "", text); if (t === tab) a.setAttribute("aria-current", "page"); if (t === "decide" && open) a.append(el("b", "", String(open))); return a; }));
      if (name === "chat" && shop.chats[id - 1]) await chatScreen(id);
      else await { charges, decide: decideScreen, rules: () => rulesScreen(said), connections }[tab]();
    }
  } catch (problem) { console.error(problem); screen.replaceChildren(el("p", "fail", "This page could not load. Check that EarnedFee is still running, then reload.")); }
  scrollTo(0, 0); screen.scrollTop = 0;
}
addEventListener("hashchange", () => route());
addEventListener("resize", () => { if ($("talk")) hold(); });
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !$("talk")) return;
  if (e.target.matches("input")) { if (e.key === "Escape" || (e.key === "Enter" && e.target.id === "note")) e.target.blur(); return; }
  if (e.key === "ArrowRight") $("next").click();
  else if (e.key === "ArrowLeft") $("back").click();
  else document.querySelectorAll("[data-a]")[Number(e.key) - 1]?.click();
});
route();
