// The order of the workspaces: the one worked in last first, by name, or as they are.
import { setShared, shared } from "herdr";

export const ORDERS = [["recent", "Most recent", "clock"], ["name", "Alphabetical", "layers"], ["none", "Unsorted", "minus"]];
const KEY = "spaces.order";

// The choice is kept in storage; the shared copy makes every part of the mod redraw with it.
export const orderMode = () => {
  const mode = shared(KEY) ?? localStorage.getItem(KEY);
  return ORDERS.some(([id]) => id === mode) ? mode : "recent";
};

export function chooseOrder(mode) {
  localStorage.setItem(KEY, mode);
  setShared(KEY, mode);
}

// Notes in `worked` (space -> time) each agent's last state change; looking at one changes nothing.
// True when something moved forward, so it is worth saving: an agent may be gone later.
export function noteAgents(worked, agents, spaceByTab) {
  let changed = false;
  for (const a of agents) {
    const id = spaceByTab.get(a.tab);
    if (id && a.since > (worked[id] ?? 0)) { worked[id] = a.since; changed = true; }
  }
  return changed;
}

// `rows`: a repo's checkout followed by its worktrees (tree: true). Each such group moves as one,
// inside its machine's block.
function sorted(rows, ofGroup, ofTree) {
  const groups = [], machines = [];
  for (const r of rows) {
    if (r.tree && groups.length) groups.at(-1).push(r);
    else groups.push([r]);
    if (!machines.includes(r.w.machine ?? null)) machines.push(r.w.machine ?? null);
  }
  const block = g => machines.indexOf(g[0].w.machine ?? null);
  return groups.sort((a, b) => block(a) - block(b) || ofGroup(a, b))
    .flatMap(([main, ...trees]) => [main, ...trees.sort(ofTree)]);
}

// Spaces never worked in keep the order they had.
export function byRecent(rows, times) {
  const at = r => times[r.w.id] ?? 0;
  const newest = g => Math.max(...g.map(at));
  return sorted(rows, (a, b) => newest(b) - newest(a), (a, b) => at(b) - at(a));
}

// By the name's letters and numbers, so a leading emoji doesn't decide.
export function byName(rows) {
  const key = r => r.w.name.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase();
  const compare = (a, b) => key(a).localeCompare(key(b), undefined, { numeric: true });
  return sorted(rows, (a, b) => compare(a[0], b[0]), compare);
}
