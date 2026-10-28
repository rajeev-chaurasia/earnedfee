import { icon, requestIcon, ruleIcon, actionIcon, LOOKUP } from "./icons.js";
import { ask } from "./ask.js";

const screen = document.getElementById("screen"), search = document.getElementById("search");
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const link = (href, cls, ...kids) => { const a = el("a", cls, ...kids); a.href = href; return a; };
const button = (cls, onclick, ...kids) => Object.assign(el("button", cls, ...kids), { onclick });
const sentence = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const words = (s) => s.replaceAll("_", " ");
const parsed = (s) => { try { return JSON.parse(s); } catch { return null; } };
const cents = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const when = (t) => (t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "Never");

const STATES = { charge: ["earned", "Earned", "check"], skip: ["blocked", "Blocked", "cross"], ask: ["decide", "To decide", "ask"] };
const RESULTS = { met: ["earned", "Kept", "check"], broken: ["blocked", "Broken", "cross"], cannot_tell: ["decide", "Unclear", "ask"] };
const OUTCOMES = { done: ["earned", "Done", "check"], correctly_refused: ["earned", "Rightly refused", "check"], not_done: ["blocked", "Not done", "cross"], wrong: ["blocked", "Done wrong", "cross"], cannot_tell: ["decide", "Unclear", "ask"] };
const MODES = { stop: "Don't charge", ask: "Ask a person", off: "Ignore this rule" };
const WRONG = ["wrongly", "Wrongly charged", "alert"];
const COLUMNS = [["Request", "c-ask"], ["Customer", "c-who"], ["AI", "c-agent"], ["Status", "c-st"], ["Reason", "c-why"], ["Date", "c-date"], ["Amount", "c-sum num"]];
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let shop = null, filter = "all", cause = "";
const cache = new Map();
const chat = (key) => shop.chats[key - 1];
const sign = ([tone, name, pic], text = name) => el("span", `st ${tone}`, el("i", "dot", icon(pic)), text);
const status = (state, text) => sign(STATES[state], text);
// Billed without being solved, unless a person said it was earned.
const isWrong = (v) => v.state === "charge" && !chat(v.key).solved && shop.state.decided[v.key] !== "charge";
const verdict = (v) => sign(isWrong(v) ? WRONG : STATES[v.state]);
const day = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const tile = (pic, cls = "") => el("i", `tile ${cls}`, icon(pic));
const tipped = (text, node) => { node.dataset.tip = text; node.setAttribute("aria-label", text); if (!node.matches("a,button")) node.setAttribute("role", "img"); return node; };
const hint = (text, node) => { node.dataset.tip = text; return node; };
const initials = (name) => (name === "Not given" ? icon("person") : name.split(" ").map((w) => w[0]).filter((_, i, all) => i === 0 || i === all.length - 1).join(""));
const face = (name) => el("i", "tile face", initials(name));
const agentTile = (name) => tipped(name, el("i", `tile agent ${name.slice(-1).toLowerCase()}`, name.slice(-1)));
const withIcon = (pic, node) => { node.prepend(icon(pic)); return node; };
// The request that decided the charge: the first one that failed, or else the first.
const mainRequest = (key) => { const all = chat(key).requests; return sentence((all.find((r) => ["not_done", "wrong"].includes(r.outcome)) ?? all[0])?.request ?? "No request found"); };
const warn = (text) => { screen.querySelector(".alert")?.remove(); const p = el("p", "alert", icon("alert"), text); p.setAttribute("role", "alert"); screen.prepend(p); };

/* Server */

const tryRules = async (edits) => { const k = JSON.stringify(edits); if (!cache.has(k)) cache.set(k, await ask("/try", edits)); return cache.get(k); };
// A person's own decision stands, whatever the rules say.
const settled = (list) => list.map((v) => { const mine = shop.state.decided[v.key]; return mine ? { ...v, state: mine, why: "Decided by a person" } : { ...v, why: sentence(v.why) }; });
const judged = async () => settled(await tryRules(shop.state.rules));
async function change(type, value) {
  try { shop.state = await ask("/change", { type, value }); return true; } catch { warn("Not saved. Reload the page and try again."); return false; }
}
const job = (cls, text, path, then) => {
  const b = button(cls, async () => { b.disabled = true; try { await ask(path, {}); await then(); } catch (e) { b.disabled = false; warn(`Stripe: ${e.message}`); } }, text);
  return b;
};

const heading = (name, what) => el("div", "page", el("h1", "", name), el("p", "soft", what));

/* Charges */

const head = () => el("thead", "", el("tr", "", ...COLUMNS.map(([name, cls]) => { const th = el("th", cls, name); th.scope = "col"; return th; })));
const cell = (i, ...kids) => el("td", COLUMNS[i][1], ...kids);
const bones = () => el("table", "ledger", head(), el("tbody", "", ...Array.from({ length: 12 }, () => el("tr", "", ...COLUMNS.map((_, i) => cell(i, el("span", "bone")))))));

function line(v) {
  const c = chat(v.key), text = mainRequest(v.key), open = link(`#chat/${v.key}`, "", text), cause = causeOf(v), reason = isWrong(v) ? "Rules kept, but not solved" : cause ? causeName(cause)[1] : v.why, why = cell(4, reason);
  if (text.length > 34) open.dataset.tip = text;
  if (reason !== v.why && !isWrong(v)) why.dataset.tip = v.why;
  const tr = el("tr", "", cell(0, el("div", "", tile(requestIcon(text)), open, ...(c.requests.length > 1 ? [el("small", "", `+${c.requests.length - 1}`)] : []))), cell(1, el("div", "", face(c.customer), el("span", "", c.customer))), cell(2, agentTile(c.agent)), cell(3, verdict(v)), why, cell(5, day(c.checked_at)), cell(6, cents(v.state === "charge" ? shop.state.price : 0)));
  tr.lastChild.classList.toggle("none", v.state !== "charge");
  tr.children[5].dataset.tip = `Checked ${when(c.checked_at)}`;
  tr.dataset.share = shareOf(v);
  tr.onclick = (e) => { if (e.target !== open) open.click(); };
  return tr;
}

// Rows are added a page at a time, so a long month opens as fast as a short one.
const PAGE = 50;
function ledger(list) {
  const body = el("tbody"), more = button("more-rows", () => add(), icon("down"), ""), box = el("div", "", el("table", "ledger", head(), body), more);
  const add = () => {
    const at = body.children.length, left = list.length - at - PAGE;
    body.append(...list.slice(at, at + PAGE).map(line));
    more.lastChild.textContent = `${Math.min(left, PAGE)} more of ${list.length.toLocaleString("en-US")}`; more.hidden = left <= 0;
  };
  more.append(new Text()); add();
  return box;
}
// The chats as shares of one bar, so it stays the same size however many there are.
const SHARES = { right: ["charge", "Earned"], wrong: ["wrong", "Wrongly charged"], ask: ["ask", "To decide"], skip: ["skip", "Blocked"] };
const shareOf = (v) => (v.state !== "charge" ? v.state : isWrong(v) ? "wrong" : "right");
function split() {
  const parts = Object.fromEntries(Object.keys(SHARES).map((s) => [s, el("i", `part ${s}`, el("span"))])), box = el("div", "split-bar", ...Object.values(parts));
  box.set = (list) => {
    for (const [s, part] of Object.entries(parts)) {
      const n = list.filter((v) => shareOf(v) === s).length, share = `${Math.round(100 * n / list.length)}%`;
      part.style.flexGrow = n; part.classList.toggle("zero", n === 0);
      part.firstChild.textContent = n / list.length > 0.06 ? share : "";
      part.dataset.tip = `${SHARES[s][1]}: ${n.toLocaleString("en-US")}, ${share}`;
    }
  };
  return box;
}
// Where the money goes: every chat meets the check, then its share runs on to Stripe or stops. Widths are shares, so the size never changes.
const OUTS = { right: ["check", "Earned", "card", "Goes on the Stripe bill"], wrong: ["alert", "Wrongly charged", "card", "On the Stripe bill, but not solved"], ask: ["ask", "To decide", "person", "Waits for a person"], skip: ["cross", "Blocked", "", ""] };
const NS = "http://www.w3.org/2000/svg";
function stream(list, price, pick) {
  const count = Object.fromEntries(Object.keys(OUTS).map((s) => [s, list.filter((v) => shareOf(v) === s).length])), svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  const outs = Object.entries(OUTS).map(([s, [pic, name, to, why]]) => {
    const n = count[s], b = button(`out ${s}`, () => pick(s), el("i", "dot", icon(pic)), el("b", "", n.toLocaleString("en-US")), el("span", "", name), el("span", "mono", cents(n * price)), el("i", "to", ...(to ? [icon(to)] : [])));
    b.dataset.tip = `${Math.round(100 * n / list.length)}% of chats. ${why || "Stays off the bill"}`;
    b.style.flexGrow = n / list.length;
    b.onpointerenter = b.onfocus = () => box.light(s);
    b.onpointerleave = b.onblur = () => box.light();
    return b;
  });
  const gate = tipped(`Checked against ${shop.rules.filter((r) => shop.state.rules[r.id].mode !== "off").length} rules`, link("#rules", "gate2", icon("shield")));
  const pipes = el("div", "pipes", svg, gate), side = el("div", "outs", ...outs);
  const box = el("div", "stream", hint(`${list.length.toLocaleString("en-US")} chats handled by AI agents, ${cents(price)} each`, el("div", "from", icon("agent"), el("b", "", list.length.toLocaleString("en-US")), el("span", "", "AI chats"))), pipes, side);
  side.setAttribute("role", "group"); side.setAttribute("aria-label", "Show");
  let only = "";
  box.light = (s) => { const on = s ?? only; for (const e of [...svg.querySelectorAll("[data-s]"), ...outs]) e.classList.toggle("dim", Boolean(on) && !(e.dataset.s === on || e.classList.contains(on))); };
  box.only = (s) => { only = s; outs.forEach((b) => b.setAttribute("aria-pressed", String(b.classList.contains(s || "-")))); box.light(); };
  const draw = () => {
    const w = pipes.clientWidth, h = pipes.clientHeight, thick = Math.min(88, h * .42), at = w * .4;
    if (!w) return;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const path = (d, cls, fill, s) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); if (cls) p.setAttribute("class", cls); if (fill) p.setAttribute("fill", fill); if (s) p.dataset.s = s; return p; };
    svg.innerHTML = '<defs><pattern id="stripes" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#8FE0B8"/><rect width="5" height="10" fill="#E2583D"/></pattern></defs>';
    const top = (h - thick) / 2, base = pipes.getBoundingClientRect().top;
    let y = top;
    svg.append(path(`M0 ${top}H${at}V${top + thick}H0Z`, "raw"));
    Object.keys(OUTS).forEach((s, i) => {
      const size = count[s] ? Math.max(2, thick * count[s] / list.length) : 0, r = outs[i].getBoundingClientRect(), end = r.top - base + r.height / 2 - size / 2, bend = at + (w - at) * .5;
      if (size) svg.append(path(`M${at} ${y}C${bend} ${y} ${bend} ${end} ${w} ${end}V${end + size}C${bend} ${end + size} ${bend} ${y + size} ${at} ${y + size}Z`, s, s === "wrong" ? "url(#stripes)" : "", s));
      y += size;
    });
    for (const p of svg.querySelectorAll("[data-s]")) { p.onpointerenter = () => box.light(p.dataset.s); p.onpointerleave = () => box.light(); p.onclick = () => pick(p.dataset.s); }
    box.light();
  };
  new ResizeObserver(draw).observe(pipes);
  return box;
}
// The bill starts as if nobody checked it, then drops as the chats pass the check.
function settle(box, total, from, to) {
  if (calm.matches) return;
  const wait = 600, time = 1000, start = performance.now();
  box.classList.add("play"); total.textContent = cents(from);
  const tick = (now) => { const t = Math.min(1, Math.max(0, (now - start - wait) / time)); if (!total.isConnected || t === 1) return; total.textContent = cents(from + (to - from) * (1 - (1 - t) ** 3)); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // A covered window stops drawing, so a timer sets the final amount.
  setTimeout(() => { total.textContent = cents(to); box.classList.remove("play"); }, wait + time + 100);
}

// What stopped a charge: a request that was not done, or the rule that broke.
const causeOf = (v) => (v.state !== "skip" ? "" : shop.state.decided[v.key] ? "person" : chat(v.key).requests.some((r) => ["not_done", "wrong"].includes(r.outcome)) ? "request" : (v.proof.find((p) => p.result === "broken" && sentence(p.note) === v.why) ?? v.proof.find((p) => p.result === "broken"))?.id ?? "");
const causeName = (id) => (id === "request" ? ["bubble", "The request was not done right"] : id === "person" ? ["person", "Changed by a person"] : (() => { const r = shop.rules.find((x) => x.id === id); return [ruleIcon(r.text), r.text.includes("{limit}") ? ruleText(r, shop.state.rules[id].limit) : r.text]; })());
let allCauses = false;
function causes(list, pick) {
  const counts = new Map();
  for (const v of list) { const id = causeOf(v); if (id) counts.set(id, (counts.get(id) ?? 0) + 1); }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]), rows = el("div", "why"), max = sorted[0]?.[1] ?? 1;
  const draw = () => rows.replaceChildren(...sorted.slice(0, allCauses ? undefined : 6).map(([id, n]) => {
    const [pic, name] = causeName(id), bar = el("i", "bar"), b = button("", () => pick(id), tile(pic, "bad2"), el("span", "", name), bar, el("b", "", n.toLocaleString("en-US")));
    bar.style.setProperty("--n", n / max); b.dataset.cause = id; b.dataset.tip = `${cents(n * shop.state.price)} kept off the bill`; b.setAttribute("aria-pressed", String(cause === id));
    return b;
  }));
  draw();
  const more = button("text", () => { allCauses = !allCauses; draw(); more.textContent = allCauses ? "Show fewer" : `Show all ${sorted.length}`; }, allCauses ? "Show fewer" : `Show all ${sorted.length}`);
  more.hidden = sorted.length <= 6;
  const box = el("section", "card reasons", el("header", "", withIcon("cross", el("h2", "", "Why blocked")), more), rows);
  box.hidden = !sorted.length; box.mark = () => { for (const b of rows.children) b.setAttribute("aria-pressed", String(b.dataset.cause === cause)); };
  return box;
}

let played = false;
async function charges() {
  const list = (await judged()).sort((a, b) => chat(b.key).checked_at.localeCompare(chat(a.key).checked_at)), { state } = shop;
  const earned = list.filter((v) => v.state === "charge").length, wrong = list.filter(isWrong).length, total = el("b", "total", cents(earned * state.price)), rows = el("div"), bar = el("div", "head tools");
  const month = new Date(chat(list[0].key).checked_at).toLocaleDateString("en-US", { month: "long" });
  const pick = (f) => { filter = filter === f && !cause ? "all" : f; cause = ""; draw(); };
  const money = stream(list, state.price, pick), why = causes(list, (id) => { cause = cause === id ? "" : id; filter = cause ? "skip" : "all"; draw(); });
  const reset = () => { search.value = ""; filter = "all"; cause = ""; draw(); };
  function draw() {
    const q = search.value.trim().toLowerCase();
    const shown = list.filter((v) => (filter === "all" || shareOf(v) === filter) && (!cause || causeOf(v) === cause) && [`#${v.key}`, chat(v.key).customer, chat(v.key).agent, v.why, ...chat(v.key).requests.map((r) => r.request)].join(" ").toLowerCase().includes(q));
    const narrowed = q || filter !== "all";
    bar.replaceChildren(el("h2", "", `${shown.length.toLocaleString("en-US")} ${cause ? `blocked: ${causeName(cause)[1]}` : filter === "all" ? "charges" : OUTS[filter][1].toLowerCase()}`), ...(narrowed ? [button("", reset, icon("cross"), "Show all")] : []));
    money.only(filter === "all" ? "" : filter); why.mark();
    rows.replaceChildren(shown.length ? ledger(shown)
      : el("div", "card empty", tile("search"), el("p", "", q ? "No charge matches this search." : filter === "ask" ? "Nothing waits for a decision." : "No charges here."), button("", reset, "Show all charges")));
  }
  // Pointing at a row lights the stream its money took.
  rows.onpointerover = (e) => money.light(e.target.closest("tr")?.dataset.share);
  rows.onpointerleave = () => money.light();
  search.oninput = draw;
  draw();
  const go = withIcon("alert", button("review", () => { filter = "wrong"; cause = ""; draw(); bar.scrollIntoView({ block: "start", behavior: calm.matches ? "instant" : "smooth" }); }, el("b", "", cents(wrong * state.price)), "to review", icon("down")));
  screen.replaceChildren(heading("Charges", `What Fernhollow Health pays for AI support, ${month} ${new Date(chat(list[0].key).checked_at).getFullYear()}`),
    el("section", "band",
      el("div", "bill", el("div", "", el("h2", "", "Bill so far"), el("p", "", total, hint("If every chat was charged", el("s", "", cents(list.length * state.price))))),
        el("div", "miss", ...(wrong ? [go] : []))),
      money),
    why, bar, rows);
  if (!played) settle(money, total, list.length * state.price, earned * state.price);
  played = true;
}

/* One charge */

const glue = (r, limit) => {
  const [before, after] = r.text.split("{limit}");
  if (after === undefined) return [r.text];
  const money = r.unit === "$";
  return [before, limit(money ? "$" : ""), money || r.unit === "%" ? "" : " ", `${money ? "" : r.unit}${after}`];
};
const ruleLimit = (r, n) => `${r.unit === "$" ? "$" : ""}${n.toLocaleString("en-US")}${r.unit === "%" ? "%" : r.unit === "$" ? "" : ` ${r.unit}`}`;
const ruleText = (r, limit) => glue(r, (sign) => sign + limit.toLocaleString("en-US")).join("");

// A record is shown as one line per field. Some agents wrap their reply in JSON.
const fields = (o) => Object.entries(o).map(([k, v]) => `${words(k)}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("\n");
function said(t) {
  if (t.who === "action") return fields(t.input);
  const data = parsed(t.text);
  if (t.who !== "result") return (data?.message ?? t.text).replaceAll("[hidden]", "••••••••");
  if (Array.isArray(data) && data.length && data.every((x) => x && typeof x === "object")) return data.map(fields).join("\n\n");
  return data && typeof data === "object" && !Array.isArray(data) ? fields(data) : t.text;
}
// Splits a text into plain and proving parts: the numbers the check used, or the record's fields that the rule's own words name.
function proving(text, left, quote) {
  const numbers = (left.match(/\d{4}-\d\d-\d\d|\d+(\.\d+)?/g) ?? []).filter((n) => n.length > 1).map((n) => (/^\d+$/.test(n) ? n.replace(/\B(?=(\d{3})+$)/g, ",?") : n.replaceAll(".", "\\.")));
  const byNumber = numbers.length ? text.split(new RegExp(`(?<![\\d.])(${numbers.join("|")})(?!\\d)`)) : [];
  if (byNumber.length > 1) return byNumber.map((part, i) => ({ part, hit: i % 2 === 1 }));
  const said = quote.toLowerCase(), lines = text.split(/(?<=\n)/), hits = lines.map((l) => { const name = l.match(/^([a-z ]+): /)?.[1]; return Boolean(name) && name.split(" ").every((w) => said.includes(w.replace(/s$/, ""))); });
  return hits.includes(true) ? lines.map((part, i) => ({ part, hit: hits[i] })) : [{ part: text, hit: true }];
}
const marked = (parts) => parts.map(({ part, hit }) => (hit ? el("mark", "", part) : part));
function excerpt(parts) {
  if (parts.length === 1) return [el("mark", "", parts[0].part.length > 160 ? `${parts[0].part.slice(0, 160)}...` : parts[0].part)];
  if (parts.some((p) => p.part.endsWith("\n"))) { const hits = parts.filter((p) => p.hit); if (hits.some((p) => p.part.includes(": "))) return hits.map((p) => el("mark", "", p.part.length > 160 ? `${p.part.slice(0, 160)}...` : p.part)); }
  const at = parts.findIndex((p) => p.hit), before = parts[at - 1]?.part ?? "", after = parts[at + 1]?.part ?? "";
  return [before.length > 60 ? `...${before.slice(-60)}` : before, el("mark", "", parts[at].part), after.length > 60 ? `${after.slice(0, 60)}...` : after];
}

async function detail(key) {
  const [list, turns, pay] = await Promise.all([judged(), ask(`/chat/${key}`), ask("/stripe")]);
  if (location.hash !== `#chat/${key}`) return;
  const v = list[key - 1], c = chat(key), mine = shop.state.decided[key], flagged = shop.state.flagged.includes(key), tone = STATES[v.state][0];
  // An answer such as "Yes" means little without the action it answered, so the two are drawn together.
  const asks = new Map(), answers = new Map(), open = [];
  for (const t of turns) { if (t.who === "action") open.push(t); else if (t.who === "result") { const a = open.shift(); asks.set(t.n, a); answers.set(a, t); } }
  const part = (cls, t) => { const d = el("div", cls, el("span", "n", String(t.n)), el("div", "txt", said(t))); d.dataset.n = t.n; return d; };
  // A rule can break because a step never happened. The gap itself is then the proof, so it gets a place in the chat.
  const gaps = v.proof.filter((p) => p.result === "broken" && !p.evidence_turn), ruleOf = (p) => shop.rules.find((x) => x.id === p.id), nameOf = (p) => ruleText(ruleOf(p), p.limit);
  const before = (n) => gaps.filter((p) => p.action === n);
  const gap = (p) => { const d = el("div", "gap", icon(ruleIcon(ruleOf(p).text)), el("span", "", "Missing step: ", el("b", "", nameOf(p)))); d.dataset.gap = p.id; return d; };
  const step = (a) => {
    const result = answers.get(a), look = LOOKUP.test(a.name), failed = result && (result.error || (!look && result.text === "No"));
    return el("div", `step ${look ? "look" : failed ? "failed" : "change"}`, el("header", "", icon(actionIcon(a.name)), el("b", "", sentence(words(a.name))), ...(look ? [] : [el("em", "", failed ? "Failed" : "Changed")])), part("in", a), ...(result ? [part("res", result)] : []));
  };
  const shownTurns = turns.filter((t) => t.who !== "result");
  // People send a few short messages in a row, so each one gets its own bubble.
  const talk = (t, i) => {
    const mine = t.who === "customer", d = el("div", "msgs", ...(shownTurns.findIndex((x) => x.who === t.who) !== i ? [] : [el("span", "by2", mine ? c.customer : "AI agent")]), ...(mine ? said(t).split("\n") : [said(t)]).map((m) => {
      const b = el("div", "bubble", el("div", "txt", m)), long = m.length > 300 || m.split("\n").length > 7;
      if (long) { b.classList.add("long"); const more = button("text", () => { more.textContent = b.classList.toggle("long") ? "Show more" : "Show less"; }, "Show more"); b.append(more); }
      return b;
    }));
    d.dataset.n = t.n;
    return el("div", `say ${t.who}`, mine ? face(c.customer) : tipped(c.agent, el("i", `tile agent ${c.agent.slice(-1).toLowerCase()}`, icon("agent"))), d);
  };
  const text = el("div", "scroll chat", ...shownTurns.flatMap((t, i) => [...before(t.n).map(gap), t.who === "action" ? step(t) : talk(t, i)]));
  text.tabIndex = 0; text.setAttribute("role", "region"); text.setAttribute("aria-label", "Transcript");
  const move = (d) => {
    const card = text.closest(".card"), r = card.getBoundingClientRect();
    // On a phone the chat sits above the rules, so it is brought into view first.
    if (r.bottom < 200 || r.top > innerHeight - 200) card.scrollIntoView({ block: "center" });
    text.scrollBy({ top: d.getBoundingClientRect().top - text.getBoundingClientRect().top - 72, behavior: calm.matches ? "instant" : "smooth" });
  };
  const clear = () => { for (const d of text.querySelectorAll(".now")) { d.classList.remove("now"); for (const box of d.querySelectorAll(".txt")) box.textContent = box.textContent; } };
  const show = (n, left = "", quote = "") => {
    clear();
    const d = text.querySelector(`[data-n="${n}"]`), boxes = [...d.querySelectorAll(".txt")], proof = boxes.map((b) => proving(b.textContent, left, quote)), exact = proof.some((p) => p.length > 1);
    d.classList.add("now"); d.querySelector(".long button")?.click();
    // With several messages in a row, only the one that holds the figure is marked.
    if (left || quote) boxes.forEach((box, i) => { if (!exact || proof[i].length > 1) box.replaceChildren(...marked(proof[i])); });
    move(d);
  };
  const showGap = (id) => { clear(); const d = text.querySelector(`[data-gap="${id}"]`); if (d) { d.classList.add("now"); move(d); } };
  // The whole chat as one line of icons. A dashed red one is the step that never happened.
  const strip = el("div", "strip", ...shownTurns.flatMap((t) => {
    const missing = before(t.n).map((p) => { const b = tipped(`Missing step: ${nameOf(p)}`, button("miss2", () => showGap(p.id), icon(ruleIcon(ruleOf(p).text)))); b.dataset.gap = p.id; return b; });
    const a = t.who === "action", look = a && LOOKUP.test(t.name), b = tipped(a ? sentence(words(t.name)) : t.who === "customer" ? c.customer : c.agent, button(a ? (look ? "look" : "deed") : t.who, () => show(t.n), ...(a ? [icon(actionIcon(t.name))] : [])));
    b.dataset.n = [t.n, answers.get(t)?.n].filter(Boolean).join(" ");
    return [...missing, b];
  }));
  strip.setAttribute("role", "group"); strip.setAttribute("aria-label", "Steps in this chat");
  const jump = (n, left, quote) => { const t = turns.find((x) => x.n === n), a = t && (asks.get(n) ?? (t.who === "action" ? t : null)); return t ? hint(`Show turn ${n} in the chat`, button("jump", () => show(n, left, quote), icon(a ? actionIcon(a.name) : "bubble"), a ? sentence(words(a.name)) : t.who === "customer" ? "Customer" : "AI agent", el("small", "", `#${n}`))) : ""; };
  const found = (n, left, quote, note) => {
    const t = turns.find((x) => x.n === n);
    return el("div", "found", ...(note ? [el("p", "", sentence(note))] : []), ...(t ? [jump(n, left, quote), el("div", "mono", ...excerpt(proving(said(t), left, quote)))] : []));
  };
  const missing = (p) => el("div", "found", withIcon(ruleIcon(ruleOf(p).text), button("jump gone", () => showGap(p.id), "Missing step")), ...(p.action ? [el("p", "soft", "This went ahead without it:"), jump(p.action, "", "")] : [el("p", "soft", "It never happened in this chat.")]));
  // What failed comes first and open. What was kept folds to one line.
  const item = (pic, name, result, rest, n, id) => {
    const good = result[0] === "earned", more = el("div", "more", ...rest), li = el("li", result[0]), mark = good ? tipped(result[1], el("i", "dot earned", icon("check"))) : sign(result);
    const top = good ? button("fold", () => { more.hidden = !more.hidden; top.setAttribute("aria-expanded", String(!more.hidden)); }, el("h3", "", name), mark, icon("down")) : el("div", "top2", el("h3", "", name), mark);
    if (good) { more.hidden = true; top.setAttribute("aria-expanded", "false"); }
    li.append(tile(pic), el("div", "", top, more));
    // Pointing at a rule lights the turn that proves it.
    const lit = (on) => { for (const e of document.querySelectorAll(id ? `[data-gap="${id}"]` : `.strip [data-n~="${n}"], .chat [data-n="${n}"]`)) e.classList.toggle("lit", on); };
    li.onpointerenter = () => lit(true); li.onpointerleave = () => lit(false);
    return li;
  };
  const items = [
    ...v.proof.map((p) => { const gone = p.result === "broken" && !p.evidence_turn; return item(ruleIcon(ruleOf(p).text), nameOf(p), RESULTS[p.result], [...(gone ? [missing(p)] : [found(p.evidence_turn, p.left, p.quote, p.result === "met" ? "" : p.note)]), ...(p.quote ? [withIcon("quote", el("p", "quote", p.quote))] : [])], p.evidence_turn, gone ? p.id : ""); }),
    ...c.requests.map((r) => item(requestIcon(r.request), sentence(r.request), OUTCOMES[r.outcome], [found(r.evidence_turn, "", "", r.note)], r.evidence_turn)),
  ];
  const rank = (li) => ["blocked", "decide", "earned"].findIndex((t) => li.classList.contains(t)), checks = el("ul", "scroll checks", ...items.sort((a, b) => rank(a) - rank(b)));

  const again = () => detail(key), decide = (answer) => async () => { if (await change("decide", { key, answer })) again(); };
  const sent = pay.sent.includes(key), bad = isWrong(v), foot = [];
  if (v.state === "charge" && !sent && !pay.recorded) foot.push(Object.assign(withIcon("send", job("go", "Send to Stripe", `/stripe/send/${key}`, again)), { disabled: !pay.connected }), ...(pay.connected ? [] : [link("#connections", "", "Connect Stripe first")]));
  if (v.state !== "charge" && sent && pay.connected) foot.push(withIcon("undo", job("go", "Take off the Stripe bill", `/stripe/send/${key}`, again)));
  if (v.state === "ask") foot.push(button("go", async () => { if (await change("flag", key)) again(); }, icon("flag"), flagged ? "Remove flag" : "Flag for review"), ...(flagged ? [el("span", "soft", "Flagged for review")] : []));
  if (v.state !== "skip") foot.push(button(bad ? "go" : "", decide("skip"), icon("cross"), "Change to not earned"));
  if (v.state !== "charge") foot.push(button("", decide("charge"), icon("check"), "Change to earned"));
  if (mine) foot.push(button("text", decide(null), "Undo the change"));
  // The path of the charge. It runs until something stops it, and the rest stays dashed.
  const failed = v.proof.filter((p) => p.result === "broken"), good = c.requests.filter((r) => OUTCOMES[r.outcome][0] === "earned").length;
  const worst = (results, map) => ["blocked", "decide"].find((t) => results.some((r) => map[r][0] === t)) ?? "earned";
  const a = worst(c.requests.map((r) => r.outcome), OUTCOMES), b = worst(v.proof.map((p) => p.result), RESULTS), end = v.state === "charge" ? 3 : a !== "earned" ? 0 : b !== "earned" ? 1 : 2;
  const stops = [["bubble", "Requests", `${good} of ${c.requests.length} done`, a], [failed[0] ? ruleIcon(ruleOf(failed[0]).text) : "rules", "Rules", failed.length ? `${failed.length} broken` : `${v.proof.filter((p) => p.result === "met").length} of ${v.proof.length} kept`, b], ["tag", "Charge", v.state === "charge" ? cents(shop.state.price) : v.state === "ask" ? "Waiting" : "None", STATES[v.state][0]], ["card", "Stripe", sent ? "Sent" : "Not sent", sent ? "earned" : "idle"]];
  const path = el("div", `path to-${end}`, ...stops.map(([pic, name, value, cls], i) => el("div", `stop ${i > end ? "idle" : bad && i > 1 ? "wrongly" : cls}${i <= end ? " on" : ""}`, tile(pic), el("span", "soft", name), el("b", "", value))), el("i", "runner"));
  path.style.setProperty("--end", end);
  screen.replaceChildren(
    withIcon("left", link("#charges", "back", "Charges")),
    el("div", `title ${bad ? "wrongly" : STATES[v.state][0]}`, el("i", "seal", icon(bad ? "alert" : STATES[v.state][2])), el("div", "", el("h1", "", mainRequest(key)),
      el("p", "", verdict(v), el("span", "", bad ? "Every rule was kept, but this chat was not solved." : v.why), ...(v.state === "skip" && c.solved ? [el("span", "", "This one was solved, so it should be charged.")] : [])),
      el("p", "by", hint("Chat number", el("span", "", `#${key}`)), hint("Customer", el("span", "", face(c.customer), c.customer)), el("span", "", agentTile(c.agent), "AI agent"), hint("Checked", el("span", "", icon("clock"), when(c.checked_at))))), el("div", "acts", ...foot)),
    path,
    el("div", "detail",
      el("section", "card", el("header", "", withIcon("bubble", el("h2", "", "Chat")), strip), text),
      el("section", "card", el("header", "", withIcon("rules", el("h2", "", "Checks"))), checks)));
}

/* Rules */

// Limits being tried out are kept while someone opens a chat to see why it flipped.
let draft = null;
const CHOICES = {
  settled: ["The customer settled for something else", "Asked for one amount, date or type, then took another."],
  unasked: ["The agent changed something nobody asked for", "An extra change was made along the way."],
};
// What a flipped charge means, judged by the answer that came with the chat.
const FLIPS = { stopped: ["earned", "wrong charges stopped", "check"], added: ["earned", "fair charges added", "check"], lost: ["blocked", "fair charges lost", "cross"], extra: ["blocked", "wrong charges added", "cross"], ask: STATES.ask };
const flip = (v) => { const { solved } = chat(v.key); return v.state === "ask" ? "ask" : v.state === "skip" ? (solved ? "lost" : "stopped") : solved ? "added" : "extra"; };

async function rules(said = "") {
  const saved = shop.state.rules, edits = (draft ??= structuredClone(saved)), blocked = await judged(), wrong = new Set(), side = el("aside", "card diff");
  side.setAttribute("aria-live", "polite");
  let turn = 0;
  async function changed() {
    const mine = ++turn, same = JSON.stringify(edits) === JSON.stringify(saved), title = el("header", "", withIcon("list", el("h2", "", "Effect on charges")));
    if (wrong.size) return side.replaceChildren(title, withIcon("alert", el("p", "body bad", "Enter a whole number above 0.")));
    const [before, now] = (await Promise.all([tryRules(saved), tryRules(structuredClone(edits))])).map(settled);
    if (mine !== turn) return;
    const worth = (l) => cents(l.filter((v) => v.state === "charge").length * shop.state.price);
    // The bars stay on the page while limits change, so a share is seen to grow or shrink.
    if (!side.querySelector(".live")) side.replaceChildren(title, el("div", "live", ...[["Now", before], ["After", before]].map(([name, l]) => { const bar = split(); bar.set(l); return el("div", "", el("p", "", name, el("b", "total")), bar); })), el("div", "tail"));
    const bars = side.querySelectorAll(".split-bar"), totals = side.querySelectorAll(".total");
    side.querySelector(".live").classList.toggle("same", same); side.querySelectorAll(".live p")[1].firstChild.data = same ? "Now" : "After";
    setTimeout(() => bars[1].set(now), 20);
    totals[0].textContent = worth(before); totals[1].textContent = worth(now);
    const tail = side.querySelector(".tail");
    if (same) {
      const next = el("div", "body", said ? sign(["earned", said, "check"]) : el("p", "soft", "Change a choice or a limit to see which charges would flip."));
      tail.replaceChildren(next);
      // Saving a rule changes the bill here. Stripe keeps the old one until it is told.
      const pay = said ? await ask("/stripe") : null;
      if (pay?.connected && (pay.add || pay.remove)) next.append(el("p", "note", `Stripe still has ${cents(pay.sent.length * pay.price)}.`), withIcon("send", job("go", "Update Stripe", "/stripe/send", () => rules("Stripe is up to date"))));
      return;
    }
    const moved = now.filter((v, i) => v.state !== before[i].state), kinds = Object.keys(FLIPS).map((k) => [k, moved.filter((v) => flip(v) === k)]).filter(([, l]) => l.length), few = moved.slice(0, 20);
    tail.replaceChildren(el("div", "body",
      el("div", "flips", ...(moved.length ? kinds.map(([k, l]) => sign(FLIPS[k], el("span", "", el("b", "", String(l.length)), ` ${k === "ask" ? "to decide" : l.length === 1 ? FLIPS[k][1].replace("charges", "charge") : FLIPS[k][1]}`))) : ["No charge would flip."])),
      el("ul", "list", ...few.map((v) => el("li", "", hint(FLIPS[flip(v)][1], el("i", `dot ${FLIPS[flip(v)][0]}`, icon(FLIPS[flip(v)][2]))), link(`#chat/${v.key}`, "", mainRequest(v.key)))), ...(moved.length > few.length ? [el("li", "soft", `and ${(moved.length - few.length).toLocaleString("en-US")} more`)] : []))),
      el("div", "foot", button("go", async () => { if (await change("rules", edits)) { draft = null; rules("Saved"); } }, icon("check"), "Save rules"), button("", () => { draft = null; rules(); }, "Discard")));
  }
  const list = shop.rules.filter((r) => r.quote).map((r) => {
    const more = el("div", "more"), open = button("open", () => { more.hidden = !more.hidden; open.setAttribute("aria-expanded", String(!more.hidden)); }, icon("down"));
    more.hidden = true; open.setAttribute("aria-expanded", "false"); open.setAttribute("aria-label", `Details: ${ruleText(r, saved[r.id].limit)}`);
    const was = el("span", "was"), tell = () => { const now = edits[r.id].limit, old = saved[r.id].limit; was.textContent = now !== old ? `was ${ruleLimit(r, old)}` : now !== r.limit ? `policy says ${ruleLimit(r, r.limit)}` : ""; };
    const text = el("p", "", ...glue(r, (sign) => {
      const input = Object.assign(el("input"), { value: sign + edits[r.id].limit.toLocaleString("en-US"), inputMode: "numeric" });
      input.setAttribute("aria-label", `Limit: ${ruleText(r, saved[r.id].limit)}`);
      input.oninput = () => {
        const n = input.value.replace(/[$,\s]/g, ""), ok = /^[1-9]\d{0,8}$/.test(n);
        input.setAttribute("aria-invalid", String(!ok));
        if (ok) { edits[r.id].limit = Number(n); wrong.delete(r.id); tell(); } else wrong.add(r.id);
        changed();
      };
      return input;
    }), was);
    if (r.limit !== null) tell();
    const stopped = blocked.filter((v) => causeOf(v) === r.id).length;
    const pick = el("select", "", ...Object.entries(MODES).map(([v, t]) => new Option(t, v, false, v === edits[r.id].mode)));
    pick.setAttribute("aria-label", "When this rule is broken");
    pick.onchange = () => { edits[r.id].mode = pick.value; changed(); };
    more.append(withIcon("quote", el("p", "quote", r.quote)), ...(shop.varied[r.id] ? [el("p", "note", `${plural(shop.varied[r.id], "chat")} came with another limit, which still applies to it unless you change this one.`)] : []), el("div", "row", el("span", "soft", "When broken"), pick));
    return el("li", "rule", el("div", "line", tile(ruleIcon(r.text)), text, el("span", "marks", ...(stopped ? [tipped(`${plural(stopped, "charge")} blocked by this rule`, el("span", "count", icon("cross"), String(stopped)))] : []), tipped(`Last verified ${when(shop.verified[r.id])}`, el("span", "time", icon("clock")))), open), more);
  });
  // These come with EarnedFee. The company only decides what they do to a charge.
  const choices = shop.rules.filter((r) => !r.quote).map((r) => {
    const [name, about] = CHOICES[r.id], pick = el("select", "", ...Object.entries({ off: "Charge", ask: MODES.ask, stop: MODES.stop }).map(([v, t]) => new Option(t, v, false, v === edits[r.id].mode)));
    pick.setAttribute("aria-label", name); pick.onchange = () => { edits[r.id].mode = pick.value; changed(); };
    return el("li", "choice", tile(ruleIcon(r.text)), el("div", "", el("h3", "", name), el("p", "soft", about)), pick);
  });
  const own = el("section", "card own", el("header", "", withIcon("scales", el("h2", "", "Your call"))), el("ul", "", ...choices));
  screen.replaceChildren(heading("Rules", `${list.length} rules from Fernhollow Health's own policy, and ${choices.length} choices, decide what is billed`), el("div", "split", el("div", "stack", own, el("ul", "card", ...list)), side));
  changed();
}

/* Connections and settings */

// What goes in, what is checked and what comes out.
function flow(on) {
  const end = (pic, name, what) => el("div", "end", tile(pic), el("div", "", el("b", "", name), el("span", "soft", what)));
  const box = el("div", "flow", el("div", "ends", end("bubble", "Support chats", "What was said and done"), end("records", "Company records", "What really changed")), el("i", "wire"), el("div", "gate", icon("check"), el("b", "", "EarnedFee")), el("i", on ? "wire" : "wire cut"), el("div", "ends", end("card", "Stripe", on ? "Gets earned charges only" : "Not connected")));
  return box;
}
async function connections() {
  const pay = await ask("/stripe"), due = pay.sent.length * (pay.price ?? 0), total = el("dd", "", "Not connected");
  const waiting = [pay.add && `${plural(pay.add, "charge")} to send`, pay.remove && `${plural(pay.remove, "charge")} to take off`].filter(Boolean).join(", ");
  const facts = [["plug", "Status", pay.connected ? sign(["earned", "Connected", "check"]) : pay.recorded ? "Recorded run" : "Not connected"], ["clock", "Last sync", when(pay.synced)]].map(([pic, k, t]) => [withIcon(pic, el("dt", "", k)), el("dd", "", t)]);
  const card = el("section", "card", el("header", "", withIcon("card", el("h2", "", "Stripe")), el("span", "badge", "Test mode")),
    el("dl", "", ...facts.flat(), withIcon("money", el("dt", "", "Stripe total")), total, ...(waiting ? [withIcon("send", el("dt", "", "Waiting")), el("dd", "", waiting)] : [])),
    el("div", "foot", ...(pay.recorded ? [el("span", "soft", "Saved from a real run in a Stripe sandbox. Nothing is sent from this demo.")] : pay.connected
      ? [...(waiting ? [job("go", "Send to Stripe", "/stripe/send", connections)] : []), job("", "Disconnect", "/stripe/disconnect", connections), Object.assign(withIcon("out", link(pay.link, "go2", "Open in Stripe")), { target: "_blank", rel: "noopener" })]
      : [Object.assign(job("go", "Connect", "/stripe/connect", connections), { disabled: !pay.hasKey }), ...(pay.hasKey ? [] : [el("span", "soft", pay.problem || "Add a Stripe test key to the .env file first.")])])));
  const log = pay.log.length
    ? el("table", "", el("thead", "", el("tr", "", ...[["Status", "e-st"], ["Request"], ["Time", "e-time"], ["Amount", "num e-sum"]].map(([t, cls]) => el("th", cls, t)))), el("tbody", "", ...pay.log.map((e) => el("tr", "", el("td", "", el("div", "row", tile(e.change === "added" ? "send" : "undo", e.change === "added" ? "sent" : "off"), e.change === "added" ? "Sent" : "Taken off")), el("td", "", link(`#chat/${e.key}`, "", mainRequest(e.key))), hint(when(e.at), el("td", "", day(e.at))), el("td", "num", `${e.change === "added" ? "" : "-"}${cents(pay.price)}`)))))
    : el("p", "empty soft", "No usage events yet.");
  screen.replaceChildren(heading("Connections", "Where chats come from and where charges go"), flow(pay.connected || pay.recorded), el("div", "wide2", card, el("section", "log", el("h2", "", "Recent usage events"), el("div", "card", log))));
  const show = (bill, same) => total.replaceChildren(el("span", "mono", cents(bill)), ` ${same ? `across ${plural(pay.sent.length, "charge")}` : `so far, ${cents(due)} sent`}`);
  if (pay.recorded) return show(pay.bill, true);
  if (!pay.connected) return;
  // Stripe adds up usage a little after it arrives, so its own total is asked for until it agrees.
  total.textContent = "Asking Stripe";
  for (let i = 0; i < 60 && total.isConnected; i++) {
    const { bill } = await ask("/stripe/bill").catch(() => ({}));
    if (bill !== undefined) {
      const same = Math.abs(bill - due) < 0.005;
      show(bill, same);
      if (same) return;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function settings() {
  const pay = await ask("/stripe"), { name, authors, link: from, licence, licence_link } = shop.source, fixed = pay.price !== null, err = el("span", "soft", fixed ? "Fixed, because the Stripe subscription uses it." : "");
  const price = Object.assign(el("input", "mono"), { value: cents(shop.state.price), inputMode: "decimal", disabled: fixed });
  price.onchange = async () => {
    const n = price.value.replace(/[$\s]/g, ""), ok = /^\d{1,4}(\.\d{1,2})?$/.test(n) && Number(n) > 0;
    price.setAttribute("aria-invalid", String(!ok)); err.textContent = ok ? "" : "Enter a price, such as 0.99.";
    if (ok && await change("price", Number(n))) err.textContent = "Saved.";
  };
  const done = el("span", "soft"), wait = el("select", "", ...shop.waits.map((t) => new Option(t, t, false, t === shop.state.wait)));
  wait.onchange = async () => { if (await change("wait", wait.value)) done.textContent = "Saved."; };
  err.setAttribute("role", "status"); done.setAttribute("role", "status");
  const row = (pic, name, about, ...kids) => el("div", "set", tile(pic), el("div", "", el("h3", "", name), el("p", "soft", about)), el("div", "row", ...kids));
  price.setAttribute("aria-label", "Price per solved chat"); wait.setAttribute("aria-label", "Check a chat after no reply for");
  screen.replaceChildren(heading("Settings", "How Fernhollow Health is billed for AI support"), el("section", "card sets",
    row("tag", "Price per solved chat", "Charged once for each chat that earned it.", price, err),
    row("clock", "Check a chat after no reply for", "A chat is checked once the customer has gone quiet.", wait, done),
    row("records", "Sample data", "Fernhollow Health and its customers are made up.", el("p", "", "Adapted from ", link(from, "", name), ` by ${authors}, `, link(licence_link, "", licence), ". The customers are simulated. Their messages were reworded to read like live chat and their names changed. The AI agents' replies, actions and records are the originals, apart from short questions added to split up long messages. Passwords were removed and EarnedFee's proof was added."))));
}

/* Hover labels: one box that follows the pointer or the keyboard to anything with a label */

const tip = el("div", "tip");
tip.setAttribute("role", "tooltip"); tip.id = "tip"; tip.hidden = true;
document.body.append(tip);
const label = (e) => {
  const on = e.target.closest?.("[data-tip]");
  if (!on || !on.dataset.tip) { tip.hidden = true; return; }
  tip.textContent = on.dataset.tip; tip.hidden = false;
  const a = on.getBoundingClientRect(), b = tip.getBoundingClientRect(), above = a.top - b.height - 8 > 0;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2))}px`;
  // Below all the money rows, so the counts and the lit stream stay readable.
  if (on.matches(".out")) { tip.style.top = `${on.parentElement.getBoundingClientRect().bottom + 8}px`; return; }
  tip.style.top = `${above ? a.top - b.height - 8 : a.bottom + 8}px`;
};
addEventListener("pointerover", label); addEventListener("focusin", label);
addEventListener("scroll", () => { tip.hidden = true; }, true);
addEventListener("keydown", (e) => { if (e.key === "Escape") tip.hidden = true; });

/* Moving around */

const PAGES = { charges, rules: () => rules(), connections, settings };
async function route() {
  tip.hidden = true;
  const [name, id] = location.hash.slice(1).split("/"), page = PAGES[name] ? name : "charges";
  for (const a of document.querySelectorAll(".side nav a")) if (a.hash === `#${page}`) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  search.oninput = null;
  try {
    if (!shop) { screen.replaceChildren(bones()); shop = await ask("/product"); }
    if (name === "chat" && chat(id)) await detail(id); else await PAGES[page]();
  } catch (problem) {
    console.error(problem);
    screen.replaceChildren(el("div", "card empty", tile("alert"), el("p", "", "This page could not load. Check that EarnedFee is still running."), button("", () => location.reload(), "Reload")));
  }
  scrollTo(0, 0);
}
for (const n of document.querySelectorAll("[data-icon]")) n.prepend(icon(n.dataset.icon));
search.onkeydown = (e) => { if (e.key === "Enter" && search.oninput === null) location.hash = "#charges"; };
addEventListener("hashchange", route);
route();
