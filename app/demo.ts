import { change, chats, fresh, judge, page, validEdits } from "./product.ts";
import run from "./recorded.json" with { type: "json" };

// Stands in for the server on the public site. Changes last until the tab is closed, so every visitor starts clean.
const KEY = "earnedfee", state = () => ({ ...fresh(), ...JSON.parse(sessionStorage.getItem(KEY) ?? "{}") });

function answer(path: string, body?: any) {
  if (path === "/product") return page(state());
  if (path === "/stripe") return { ...run, recorded: true, connected: false, add: 0, remove: 0 };
  if (path === "/try" && validEdits(body)) return judge(body);
  if (path === "/change") { const next = change(state(), body); sessionStorage.setItem(KEY, JSON.stringify(next)); return next; }
  const chat = chats.find((c) => path === `/chat/${c.key}`);
  if (chat) return chat.turns;
  throw new Error(path);
}
export const ask = async (path: string, body?: unknown) => structuredClone(answer(path, body));
