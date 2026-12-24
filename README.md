# Glass Monokai

![Herdr](https://img.shields.io/badge/Herdr-0.1.21-b491ff?style=flat)
![Type](https://img.shields.io/badge/type-layout-66d9ef?style=flat)
![Tested on](https://img.shields.io/badge/tested%20on-macOS-a6e22e?style=flat)
![License](https://img.shields.io/badge/license-Apache--2.0-ff4f8b?style=flat)

A translucent [Herdr](https://herdr.dev) layout in Monokai colors. Every area is its own rounded box, and every workspace is a colored card with its agents and worktrees inside.

![Glass Monokai](glass-monokai/preview.png)

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Installation](#-installation)
- [Usage](#-usage)
- [Run and stop](#-run-and-stop)
- [Permissions](#-what-the-mods-run)
- [Known limitations](#%EF%B8%8F-known-limitations)
- [Credits](#-credits)
- [License](#-license)

---

## 🧭 Overview

- **Workspaces as cards.** Each has its color, its current branch and its agents. Worktrees get their own list under the agents.
- **Workspace order.** A sort button offers Most recent (the default: the last one an agent worked in or whose files changed; clicking moves nothing), Alphabetical, or Unsorted to order them by dragging.
- **Agents overview.** One button opens a board: Needs you, Working, Done, Idle, plus a Terminals tab.
- **Side panel.** Files with search and Git marks, Changes with diffs and commit, and Usage with your Claude Code and Codex limits.
- **Run and stop.** A project with a launch file gets a control at the right of the tabs. [How it works](#-run-and-stop).
- **Markdown viewer and editor.** Opens beside the terminal as Preview, Split or Code, with badges and pictures, Monokai code blocks, a larger view of any picture, and Edit and Save. Pictures clicked in Files open in the same pane.

The full description of every region and behavior is in [`RECIPE.md`](glass-monokai/RECIPE.md), the brief an agent can use to rebuild the layout from scratch.

---

## 🚀 Installation

### Before you start

| Requirement | Why |
| --- | --- |
| [Herdr](https://herdr.dev) (made with 0.1.21) | Runs the layout |
| `git` | Branches, file status, diffs and commit |
| `jq` | Only for the Usage panel |

### Ask your agent

In Herdr, paste this to your agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: github.com/Nelkit/herdr-glass-monokai/tree/main/glass-monokai
```

### Or by hand

`cp -n` never overwrites your files.

```sh
git clone https://github.com/Nelkit/herdr-glass-monokai
cd herdr-glass-monokai/glass-monokai
cp -n layouts/glass-monokai.json ~/.config/herdr-app/layouts/
cp -Rn mods/gm-* ~/.config/herdr-app/mods/
herdr-app do layout.switch --name glass-monokai
```

### Update

Versions and what changed in each are in [`CHANGELOG.md`](CHANGELOG.md). The install commands never overwrite, so updating takes these, run inside your clone.

> [!WARNING]
> They replace the layout file and the `gm-*` mods, including any changes you made to them. The first two commands keep a copy.

```sh
mkdir -p ~/glass-monokai-backup
cp -R ~/.config/herdr-app/mods/gm-* ~/.config/herdr-app/layouts/glass-monokai.json ~/glass-monokai-backup/
git switch main && git pull
cp glass-monokai/layouts/glass-monokai.json ~/.config/herdr-app/layouts/
cp -R glass-monokai/mods/gm-* ~/.config/herdr-app/mods/
```

To stay on one version, replace `git switch main && git pull` with `git fetch --tags && git checkout v0.5.0`.

### Confirm before closing a tab

To make `cmd-x` ask first, add this to `~/.config/herdr-app/keys.json`:

```json
"layout:glass-monokai": { "cmd-x": "gm-tabs.close_tab" }
```

### Command palette

The command palette (`cmd-t`) has these entries from this layout:

- **Open project in Finder** opens the current space's folder. On Windows and Linux it opens the system's file manager.
- **Show Agents Board** opens the same board as the sidebar's Agents button.
- **Toggle Files Panel**, **Toggle Changes Panel** and **Toggle Usage Panel** work as the panel buttons.
- **Open Project README** opens the space's `README.md` in the Markdown viewer, beside the active terminal.

### Switch back or remove

`ctrl-shift-l` switches back to your other layouts. To remove Glass Monokai, switch to another layout and delete `layouts/glass-monokai.json` and the `mods/gm-*` folders in `~/.config/herdr-app`.

---

## 💻 Usage

### Usage panel

Codex works without setup: its limits are read from the session logs in `~/.codex/sessions`.

Claude Code only gives its limits to a [statusline](https://code.claude.com/docs/en/statusline) script, so yours has to save them. Add this near the top of the script, right after it reads its input with `input=$(cat)`:

```sh
tmp="$HOME/.claude/usage.json.tmp.$$"
if printf '%s' "$input" | jq -ce 'select(.rate_limits != null) | {updated_at: (now | floor), five_hour: .rate_limits.five_hour, seven_day: .rate_limits.seven_day}' > "$tmp" 2>/dev/null; then
  mv -f "$tmp" "$HOME/.claude/usage.json"
else
  rm -f "$tmp"
fi
```

Without it, the Claude card says "No data". Everything else works.

### Optional keys

The layout works without any. To add these, merge them into `~/.config/herdr-app/keys.json`:

```json
{
  "layout:glass-monokai": {
    "cmd-e": "layout.toggle:panel",
    "cmd-x": "gm-tabs.close_tab"
  }
}
```

`cmd-e` shows or hides the side panel. `cmd-x` closes the tab after asking.

---

## 🌿 Sub-agent branches

Helpers that an agent starts in their own terminal show under it without any setup. Sub-agents that run inside the agent's process need one of these, and need `jq` for the hook. Start the agent from a Herdr terminal; clicking a sub-agent goes to its agent.

**Claude Code and Codex** share one hook script:

```sh
cp glass-monokai/integrations/subagents/glass-subagents.sh ~/.config/herdr-app/
```

Then merge the `hooks` from `glass-monokai/integrations/subagents/hooks.json` into `~/.claude/settings.json` (Claude Code) or `~/.codex/hooks.json` (Codex, which asks you to trust them with `/hooks`). Codex support is untested.

**Pi**, for its `subagent` tool extension:

```sh
cp glass-monokai/integrations/subagents/glass-subagents.ts ~/.pi/agent/extensions/
```

---

## 🚦 Run and stop

Start and stop a project's services from the tab bar. The control appears only when the workspace's folder has a launch file.

### Add a launch file

Create `.herdr/launch.json` in the project. Comments and trailing commas are fine.

```jsonc
{
  "configurations": [
    { "name": "Backend", "command": "uv run fastapi dev", "cwd": "backend", "env": { "PORT": "8000" } },
    { "name": "Frontend", "command": "pnpm dev", "cwd": "frontend" },
    { "name": "Worker", "command": "python3 worker.py", "envFile": ".env" }
  ]
}
```

| Field | Required | What it does |
| --- | --- | --- |
| `name` | Yes | Shown in the list and on the pane. A repeated name is ignored |
| `command` | Yes | Any shell command |
| `cwd` | No | Where it runs, absolute or from the project's folder. Default: the project's folder |
| `env` | No | Variables for this service |
| `envFile` | No | A file of variables, relative to `cwd`. It is read as a shell script, so quote values with spaces |

`${workspaceFolder}` and `${workspaceRoot}` stand for the project's folder.

### How it works

- **The control.** It shows a service's name, with the icon of its tool, and a play button that becomes stop while the service runs.
- **Several services.** Click the name to open the list: pick the service the button acts on, play or stop each one, or use **Run all** and **Stop all**. A badge counts those running.
- **Where they run.** The first service opens a `Run` tab after your other tabs, and the next ones share it: two side by side, three as one beside two stacked, four as two by two. Each runs in your shell, so tools set up in its profile are found.
- **Stop** ends the service and closes its pane.
- **A command that ends by itself** leaves its output, its exit code and a shell in the pane. Running it again replaces that pane.
- **Edits to the file** are picked up within a few seconds, and running services stay tracked after the mods reload.

### Projects that use VS Code

Without `.herdr/launch.json`, the project's `.vscode/launch.json` is read, so most projects need no new file. When both exist, only `.herdr/launch.json` is used.

| Configuration | What runs |
| --- | --- |
| Any with a `command` | That command |
| `node`, `pwa-node` | `runtimeExecutable` (default `node`), `runtimeArgs`, `program`, `args` |
| `python`, `debugpy` | `program` or `module` with `args`, using `python`, else `.venv/bin/python` in `cwd`, else `python3` |
| `go` | `go run` with `program` and `args` |
| `attach`, browsers and other types | Listed as **Editor only** |

Services run **without the debugger**, so breakpoints don't stop them. `preLaunchTask` and `compounds` are ignored: start a build or watcher as its own service. Configurations that use variables only the editor knows, such as `${file}` or `${input:…}`, show as **Editor only**.

---

## 🔐 What the mods run

Mods are code, so here is what these do on your computer:

- **Your project's commands:** when you press Run, and only then, the commands of its launch file run in your shell. Read them before running a project you don't trust.
- **Programs:** `git` (status, diffs, branches, and `add` and `commit` when you press Commit), `hc`, `jq`, and `sh`, `find`, `grep` and `base64` calls to list, count and preview files. The Markdown viewer uses `curl` to fetch web pictures. Web links open with `open`, `xdg-open` or `explorer`. On Windows, Files lists folders with `powershell`.
- **Files they read outside their folders:** the folders of your workspaces, `~/.claude/usage.json` and `~/.codex/sessions`.
- **Files they write:** image previews, in Herdr's own `data/` folder, and the Markdown file you edit when you press Save.
- **Network:** opening a Markdown file downloads the web pictures it links (badges, screenshots), so those servers see your request. Nothing else makes requests of its own. Workspaces on other machines go through Herdr.

> [!WARNING]
> **Commit** runs `git add -A` and then `git commit`: it takes every change in the repository, not a selection.

---

## ⚠️ Known Limitations

- **Tested on macOS only.** Run and stop, Usage and the viewer's pictures need `sh`, so they won't work on plain Windows.

---

## 🙌 Credits

- [Herdr](https://github.com/herdrdev/herdr-app) (Apache-2.0): most mods started from the ones it ships.
- [Huntaway](https://github.com/Hon-Lu/herdr-threads/tree/main/herdr-huntaway) by Hon-Lu (Apache-2.0): inspiration for the Markdown viewer and the file explorer.
- [Agent Deck](https://github.com/zztalker/herdr-agent-deck/tree/main/agent-deck) by zztalker (Apache-2.0): inspiration for the Agents overview.
- [Monokai for Herdr](https://github.com/pedroparra/herdr-monokai) by Pedro J. Parra (Apache-2.0): inspiration for the palette.
- Monokai was created by [Wimer Hazenberg](https://monokai.pro/history) in 2006. This layout is not affiliated with or endorsed by Monokai or Monokai Pro.
- Icons from [Lucide](https://lucide.dev) (ISC).

---

## 📄 License

[Apache-2.0](LICENSE). [NOTICE](NOTICE) lists what comes from where.
