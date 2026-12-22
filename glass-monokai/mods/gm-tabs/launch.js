// Run and stop a project's services. Each one runs in a pane of a "Run" tab, side by side.
// Its terminal labels itself, so what is running is read from the core and survives reloads.
import { hc, panes, readTextFile, run, setShared, shared, spaces, terminals } from "herdr";
import { FILES, parseLaunch, shellLine } from "./launch-config.js";
import { placement } from "./launch-tiles.js";

const QUEUE = "gm-launch.queue";
// Runs in the service's terminal: marks it, runs the command in the person's shell, and keeps
// the pane with its output when the command ends by itself.
const RUNNER = 'hc=$(command -v hc || echo "$HOME/.local/bin/hc"); '
  + 'mark() { "$hc" label "$HC_TERMINAL_ID" "glass.launch=$1" "glass.root=$2" "glass.state=$3" "glass.slot=$4" >/dev/null 2>&1; }; '
  + 'trap : INT; mark "$1" "$2" running "$6"; if cd "$3"; then "${SHELL:-/bin/sh}" -il +m -c "$4"; code=$?; else code=1; fi; '
  + 'mark "$1" "$2" exited "$6"; printf "\\n[%s ended with code %s]\\n" "$5" "$code"; exec "${SHELL:-/bin/sh}" -il';

function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export const activeProject = () => {
  const space = spaces().find(s => s.active);
  return space?.folder ? { space: space.id, root: space.folder.replace(/\/+$/, ""), on: space.machine ?? null } : null;
};

// The first launch file that exists, or null when the project has none.
export async function readProject({ root, on }) {
  for (const file of FILES) {
    const text = await readTextFile(`${root}/${file}`, { on }).catch(() => null);
    if (text === null) continue;
    try { return { file, configs: parseLaunch(text, root) }; }
    catch { return { file, configs: [], error: `${file} is not valid JSON` }; }
  }
  return null;
}

export const keyOf = (project, name) => hash(`${project.on ?? ""}\n${project.root}\n${name}`);
const rootOf = project => hash(`${project.on ?? ""}\n${project.root}`);

const mine = key => terminals().filter(t => t.labels?.["glass.launch"] === key && t.state === "live");
export const isRunning = key => mine(key).some(t => t.labels["glass.state"] !== "exited");

export const queued = () => shared(QUEUE) ?? [];
export function start(project, names) {
  const pending = new Set(queued().map(item => keyOf(item, item.name)));
  const wanted = names.map(name => ({ ...project, name })).filter(item => !isRunning(keyOf(project, item.name)) && !pending.has(keyOf(project, item.name)));
  setShared(QUEUE, [...queued(), ...wanted]);
}

export async function stop(project, names) {
  const keys = names.map(name => keyOf(project, name));
  setShared(QUEUE, queued().filter(item => !keys.includes(keyOf(item, item.name))));
  for (const key of keys) for (const t of mine(key)) await hc(["kill", t.address]).catch(() => {});
}

// Starts one service: tiled with the project's other services, or in a new "Run" tab.
async function open(project, config) {
  const key = keyOf(project, config.name), root = rootOf(project);
  // A pane left over from an earlier run of this service is replaced.
  const stale = mine(key).map(t => t.address);
  for (const address of stale) await hc(["kill", address]).catch(() => {});
  const group = terminals()
    .filter(t => t.labels?.["glass.root"] === root && t.state === "live" && !stale.includes(t.address))
    .map(t => ({ pane: panes().find(p => p.terminal === t.address)?.pane, slot: Number(t.labels["glass.slot"] || NaN) }))
    .filter(t => t.pane);
  const { slot, beside, direction } = placement(group);
  const argv = ["sh", "-c", RUNNER, "glass-run", key, root, config.cwd, shellLine(config), config.name, String(slot)];
  if (beside) run("pane.split", { pane: beside, direction, argv });
  else run("tab.new", { space: project.space, name: "Run", folder: project.root, argv });
  return key;
}

// The services' tab goes after every other tab of its space.
function moveLast(id) {
  const tabs = spaces().find(s => s.tabs.some(tab => tab.id === id))?.tabs;
  if (tabs && tabs.at(-1).id !== id) run("tab.move", { id, index: tabs.length });
}

// Called by the tab bar every half second: starts the queue one at a time, so that each
// new pane exists before the next one splits it.
export async function drain(state) {
  if (state.busy) return;
  const queue = queued();
  if (state.waiting) {
    const terminal = mine(state.waiting.key)[0], pane = terminal && panes().find(p => p.terminal === terminal.address);
    if (!pane && Date.now() < state.waiting.until) return;
    if (pane) {
      run("pane.rename", { pane: pane.pane, name: state.waiting.name });
      moveLast(pane.tab);
    }
    state.waiting = null;
  }
  const item = queue[0];
  if (!item) return;
  state.busy = true;
  try {
    setShared(QUEUE, queue.slice(1));
    const config = (await readProject(item))?.configs.find(c => c.name === item.name && !c.skipped);
    if (config) state.waiting = { key: await open(item, config), name: config.name, until: Date.now() + 6000 };
  } finally { state.busy = false; }
}
