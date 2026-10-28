// One set of line icons, drawn on a 24 grid.
const PATHS = {
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  rules: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  gear: "M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800",
  search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13M15.500 15.500 20 20",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.500 20.500c.8-4 3.700-6 7.500-6s6.700 2 7.500 6",
  agent: "M5 8h14v11H5zM12 8V4M9.500 12.500v2M14.500 12.500v2",
  heart: "M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10M8 12h2l1.500-2.500L13.500 14l1-2H16",
  paper: "M6 3h9l4 4v14H6zM9 11h7M9 15h7",
  scales: "M12 4v16M8 20h8M5 7h14M5 7l-2.500 6a2.700 2.700 0 0 0 5 0zM19 7l-2.500 6a2.700 2.700 0 0 0 5 0z",
  clinic: "M5 21V6h14v15M3 21h18M12 9v5M9.500 11.500h5M10 21v-3.500h4V21",
  calendar: "M4 6h16v14H4zM4 10h16M8 3.500v4M16 3.500v4",
  power: "M12 3v8M7 6.500a7.500 7.500 0 1 0 10 0",
  pencil: "M4 20l1-4L16 5l3 3L8 19z",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  percent: "M6 18 18 6M7.500 9.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4M16.500 18.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  clock: "M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17M12 7.500V12l3 2",
  money: "M12 3v18M16.500 7.500c-1-1.500-2.500-2-4.500-2-2.500 0-4.300 1.200-4.300 3.200 0 4.300 9 2.300 9 6.600 0 2-2 3.200-4.700 3.200-2.200 0-4-.7-5-2.500",
  stack: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4",
  card: "M3 6h18v12H3zM3 10h18M6.500 14.500h4",
  bubble: "M4 5h16v11H11l-4 4v-4H4z",
  records: "M5 6c0-1.700 3-3 7-3s7 1.300 7 3-3 3-7 3-7-1.300-7-3M5 6v12c0 1.700 3 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3 3 7 3s7-1.300 7-3",
  check: "M5 12.500l4.500 4.500L19 7.500",
  cross: "M6.500 6.500l11 11M17.500 6.500l-11 11",
  ask: "M8.500 9a3.500 3.500 0 1 1 5 3.200c-1 .5-1.500 1.100-1.500 2.300M12 18.500h.01",
  alert: "M12 4 2.500 20h19zM12 10v4.500M12 17.300h.01",
  signin: "M4 12h10M10.500 8.500 14 12l-3.500 3.500M11 4h8v16h-8",
  down: "M7 10l5 5 5-5",
  left: "M14 6l-6 6 6 6",
  flag: "M6 21V4h11l-2 4 2 4H6",
  undo: "M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3",
  send: "M20 4 3 11l7 3 3 7zM10 14l4-4",
  out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  quote: "M5 6h5v6c0 3-1.500 5-4 6M14 6h5v6c0 3-1.500 5-4 6",
  tag: "M4 4h8l8 8-8 8-8-8zM8 8h.01",
};
export function icon(name) {
  const make = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const s = make("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" });
  s.append(make("path", { d: PATHS[name] }));
  return s;
}
const first = (text, pairs, other) => pairs.find(([pattern]) => pattern.test(text.toLowerCase()))?.[1] ?? other;
export const requestIcon = (text) => first(text, [[/appeal/, "scales"], [/reactivat/, "power"], [/appointment|schedule/, "calendar"], [/claim/, "paper"], [/provider/, "clinic"], [/policy|coverage/, "shield"]], "bubble");
export const ruleIcon = (text) => first(text, [[/first asked/, "undo"], [/asked for every/, "alert"], [/signed in/, "lock"], [/account/, "person"], [/income/, "percent"], [/within \{limit\}/, "clock"], [/appointment/, "calendar"], [/claim must be under/, "money"], [/stay within/, "stack"], [/appealed/, "scales"], [/pending/, "paper"], [/reactivated/, "power"], [/provider/, "clinic"]], "shield");
export const LOOKUP = /^(sign_|check_|get|list|find|search|calculate|internal_)/;
export const actionIcon = (name) => (name === "sign_in" ? "lock" : LOOKUP.test(name) ? "search" : requestIcon(name.replaceAll("_", " ")) === "bubble" ? "pencil" : requestIcon(name.replaceAll("_", " ")));
