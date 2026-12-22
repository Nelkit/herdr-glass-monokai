// Modified from Herdr's shipped "sheet-side" mod (Apache-2.0). See NOTICE.
// What the sidebar and the Agents overview share: names, colors, ages, and which agents need you.
// A mod can't import another mod's files, so gm-sidebar, gm-agents and gm-status carry this same file. Change all three together.
import { image, svg } from "gpui-kit";
import { agents, panes, spaces, terminals } from "herdr";

// Keep the same title rules as the shipped Agents list.
export const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

export function labelsFor(list) {
  const leads = new Map();
  for (const pane of panes()) {
    if (!pane.terminal) continue;
    const lead = leads.get(pane.tab);
    if (!lead || (!lead.program?.agent && (pane.program?.agent || (!lead.focused && pane.focused)))) leads.set(pane.tab, pane);
  }
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const lead = many ? a : leads.get(a.tab);
    const program = lead?.program?.name;
    const live = clean(lead?.title);
    const path = /^[~/]|^[A-Za-z]:\\/.test((lead?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
    const telling = live && live !== (lead?.terminal ?? lead?.address) && live !== program && !path && !live.includes("@") && live.toLowerCase() !== lead?.program?.key;
    const label = tab ? ((tab.name === program || !tab.named || many) && telling ? live : tab.name) : a.title || a.program?.name || "";
    const detail = /^\d+$/.test(label) ? null : label;
    const key = JSON.stringify([a.space_name, detail]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    // What the agent says it's doing now, whatever its tab is called.
    const own = clean(a.title), task = own && own !== a.address && own !== a.program?.name && !/^([~/]|t\d+$)/.test(own) && !own.includes("@")
      && own.toLowerCase() !== a.program?.key ? own : null;
    labels.set(a.address, { label, detail, key, task });
  }
  for (const entry of labels.values()) {
    if (entry.detail === null && seen.get(entry.key) > 1) entry.detail = entry.label;
  }
  return labels;
}

export function age(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export function appIcon(program, size, t) {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(t.foreground)
    : image(program.icon).size(size).flex_none();
}

// Monokai hues. The tokens stay Herdr's ansi names (they are what the shared space colors store);
// ansi4 is orange here because the theme already uses cyan for ansi6.
export const PALETTE = [
  ["ansi6", "Cyan"], ["ansi3", "Yellow"], ["ansi1", "Pink"],
  ["ansi2", "Green"], ["ansi5", "Purple"], ["ansi4", "Orange"],
];
const MONO = { ansi6: "#66d9ef", ansi3: "#e6db74", ansi1: "#ff4f8b", ansi2: "#a6e22e", ansi5: "#b491ff", ansi4: "#fd971f" };
export const DEFAULT_COLOR = PALETTE[0][0];
export const colorFill = color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
  ? color : MONO[color ?? DEFAULT_COLOR] ?? MONO[DEFAULT_COLOR];

// Sub-agents that run inside their agent's own process: no terminal, only a label
// "glass.sub.<id>=<name>" written by the hooks in integrations/subagents.
export const inside = owner => Object.entries(owner?.labels ?? {})
  .filter(([key, name]) => key.startsWith("glass.sub.") && name)
  .map(([key, name]) => ({ address: `${owner.address}#${key}`, owner: owner.address, name, status: "working" }));

// The agents a person started, each with its live helpers. One whose helper waits for an answer waits too.
export function overview() {
  const all = agents(), listed = new Map(all.map(a => [a.address, a.status])), families = new Map();
  const live = terminals(), byAddress = new Map(live.map(k => [k.address, k]));
  for (const k of live) {
    if (!k.parent || k.state !== "live") continue;
    if (!families.has(k.parent)) families.set(k.parent, []);
    families.get(k.parent).push(k);
  }
  const under = parent => [...(families.get(parent) ?? []).flatMap(k => [k, ...under(k.address)]), ...inside(byAddress.get(parent))];
  const nested = new Set(all.flatMap(a => under(a.address).map(k => k.address)));
  const list = all.filter(a => !nested.has(a.address)).map(agent => {
    const helpers = under(agent.address);
    const waits = helpers.some(k => ["blocked", "error"].includes(listed.get(k.address) ?? k.status));
    return { agent, helpers, status: waits ? "blocked" : agent.status };
  });
  return { list, nested, waiting: list.filter(i => i.status === "blocked").length };
}
