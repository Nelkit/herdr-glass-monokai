// Reads a project's run configurations: .herdr/launch.json, or else VS Code's .vscode/launch.json.
// Both hold `{ "configurations": [...] }`, with comments and trailing commas allowed.
// Returns [{ name, command, cwd, env, envFile }], or { name, skipped } for what can't be run.
export const FILES = [".herdr/launch.json", ".vscode/launch.json"];

// Drops comments and trailing commas, leaving strings (URLs, globs) as they are.
export function parseJsonc(text) {
  const clean = text.replace(/^\uFEFF/, "")
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, string) => string ?? "")
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_m, string) => string ?? "");
  return JSON.parse(clean);
}

export const quote = value => `'${String(value).replace(/'/g, "'\\''")}'`;

// A virtualenv's Python when the folder has one.
const PYTHON = '"$([ -x .venv/bin/python ] && echo .venv/bin/python || echo python3)"';

// The shell command for a VS Code debug configuration, without the debugger. null: not runnable.
function commandOf(c) {
  if (typeof c.command === "string" && c.command.trim()) return c.command;
  if (c.request === "attach") return null;
  const type = String(c.type ?? "").replace(/^pwa-/, "");
  const args = Array.isArray(c.args) ? c.args.map(quote) : typeof c.args === "string" ? [c.args] : [];
  const join = parts => parts.filter(Boolean).join(" ");
  if (type === "node") {
    if (!c.program && !c.runtimeExecutable) return null;
    return join([quote(c.runtimeExecutable ?? "node"), ...(c.runtimeArgs ?? []).map(quote), c.program && quote(c.program), ...args]);
  }
  if (type === "python" || type === "debugpy") {
    if (!c.program && !c.module) return null;
    return join([c.python ? quote(c.python) : PYTHON, c.module ? `-m ${quote(c.module)}` : quote(c.program), ...args]);
  }
  if (type === "go") return c.program ? join(["go run", quote(c.program), ...args]) : null;
  return null;
}

// ${workspaceFolder} is the only variable that means something outside the editor.
function expand(value, root) {
  if (typeof value === "string") return value.replace(/\$\{(?:workspaceFolder|workspaceRoot)\}/g, () => root);
  if (Array.isArray(value)) return value.map(v => expand(v, root));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(v, root)]));
  return value;
}

export function parseLaunch(text, root) {
  const list = parseJsonc(text)?.configurations;
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.flatMap(raw => {
    if (!raw || typeof raw.name !== "string" || seen.has(raw.name)) return [];
    seen.add(raw.name);
    const c = expand(raw, root), command = commandOf(c);
    if (!command) return [{ name: c.name, skipped: "Needs the debugger: no command to run" }];
    if (/\$\{[^}]*(?:file|input|command:|config:)[^}]*\}/.test(JSON.stringify([command, c.cwd, c.env]))) return [{ name: c.name, skipped: "Uses a variable only the editor knows" }];
    const cwd = !c.cwd ? root : c.cwd.startsWith("/") ? c.cwd : `${root}/${c.cwd}`;
    return [{ name: c.name, command, cwd, env: c.env ?? {}, envFile: c.envFile ?? null }];
  });
}

// What the service's shell runs: its env file and variables, then its command.
export function shellLine({ command, env, envFile }) {
  const parts = [];
  // zsh looks a bare name up in PATH, so a relative file gets its "./".
  if (envFile) parts.push(`set -a; . ${quote(envFile.includes("/") ? envFile : `./${envFile}`)}; set +a`);
  for (const [name, value] of Object.entries(env)) if (/^[A-Za-z_]\w*$/.test(name) && value !== null) parts.push(`export ${name}=${quote(value)}`);
  parts.push(command);
  return parts.join("\n");
}
