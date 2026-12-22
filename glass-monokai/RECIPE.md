# Glass Monokai

A translucent dark window where every area is its own rounded box. On the left, each workspace is a card in its own Monokai color with its agents and worktrees inside. On the right, a panel shows Files, Changes or Usage. Markdown files open beside the terminal, and an Agents button opens a board of every agent by state. A project with a launch file, its own or VS Code's, gets Run and stop at the right of the tabs.

![Glass Monokai](preview.png)

This file is the brief: enough to build Glass Monokai from an empty folder. The files next to it are one build of it, made with Herdr 0.1.21 on macOS.

## What you see

The window is blurred, tinted `#101114f2`, with 10px of padding and 10px between boxes. A box is `#ffffff0a` with a 1px `#ffffff1c` border and 12px corners. There is no title bar: the macOS window buttons sit inside the top left box.

**Left column, 318px:**

1. **Top box** (46px): room for the window buttons, the Herdr logo (28px), a 32pxnd a "Search or run" field with the palette's shortcut.
2. **Workspaces** (fills the height). The heading has the title and a `+` on the left; on the right, an **Agents** button with a bot icon and a pink count when some need you, the sort button and the sidebar button. Then:
   - **A card per workspace with agents**: 1px border in its color (20%, or 50% for the open one), a 2.5% or 5% fill, 10px corners. Its header has a 21px folder and the name in the color, then in grey the current Git branch, `↑`/`↓` commits and the number of agents.
   - **Agent rows** (37px): the program's own icon at 21px, the title, the time in its state and a status mark. Sub-agents hang below at 31px.
   - **Worktrees** join their checkout's card. Only then do two small subtitles appear, "Agents" and "Worktrees".
   - **"No agents"**: the other workspaces, as plain rows.
3. **Footer** (76px): Settings and Add machine.

**Right side:**

1. **Tabs box** (46px, fills the width): program icon, name and status per tab, then `+`.
2. **Panel buttons box** (46px high, 281px wide): Files, Changes, Usage.
3. **Terminals**: each pane is a box with a 42px header: program, folder, branch, status and a README button. Hovering adds split, zoom and close.
4. **Side panel** (320px, hidden until you press one of its buttons), one of:
   - **Files**: counts of modified, new and deleted files, a search field, and the tree with a color per top folder and Git letters.
   - **Changes**: files with `+` and `−` counts, the diff of the chosen one, a message field and a Commit button.
   - **Usage**: a card each for Claude and Codex, with a bar per limit and when it resets.
5. **Status bar** (36px): the machine, the branch, "11 agents · 2 need you", and the palette's shortcut.

**Colors:** pink `#ff4f8b`, green `#a6e22e`, yellow `#e6db74`, cyan `#66d9ef`, purple `#b491ff`, orange `#fd971f`. Text `#ececec`, `#b9bbbe` and `#9da0a5`. Dialogs and menus are solid `#18191c`. The layout sets no font: it uses the person's.

## How it behaves

| Status | In the sidebar | On its tab |
| --- | --- | --- |
| working | yellow spinner | yellow spinner |
| blocked | pink "Needs you" pill | pink dot |
| done | cyan dot | cyan dot |
| idle | grey ring | grey ring |

- **Workspaces:** click one to open it; click the open one to fold its agents and worktrees; its folder is drawn open or closed to match. The folded sidebar keeps **Agents** under the `+` and sidebar buttons, and lists the workspaces in the same order with the same folders. A folded one still shows a mark if an agent is working, done or needs you. The sort button picks their order: **Most recent** (the default: on top, the one where an agent last changed state or, in a local git repo, files or commits last changed; opening or clicking moves nothing), **Alphabetical**, or **Unsorted**, where they keep the order you drag them into. Right-click for the menu.
- **Sidebar button:** folds the sidebar to a rail of icons, or hides it, as the layout's "Sidebar button" option says.
- **Agents button:** opens the Overview, a dialog up to 1240 × 580 with four columns (Needs you, Working, Done, Idle) and a Terminals tab for everything that isn't an agent. Click a card to go there.
- **Tabs:** click to select, double-click to rename, drag to move, scroll to switch. Closing one asks first.
- **Run control:** when the workspace folder has `.herdr/launch.json` (or else `.vscode/launch.json`), a pill sits at the right of the tabs, which scroll in the room left. It is a split button, 32px high with 9px corners: the tool's icon (from `icons/`, by the command's first known word) and the service's name, a divider, and a `#8EC174` play that becomes a `#F62634` stop while it runs. With several services the name part has a chevron and a `#8EC174` badge counting those running, and opens a 260px list drawn like the layout's boxes (`frame: "none"`): click a name to pick it, or its own play/stop; below, the file read, Run all and Stop all. Services run in panes split to the right in a tab named `Run`. Stop ends the process and closes its pane; a command that ends by itself leaves its output and a shell. Nothing runs without a click.
- **Panel buttons:** one panel at a time; pressing the open one closes it. Each workspace remembers its own.
- **Markdown:** the README button or a `.md` file in Files opens a viewer pane on the right, one per tab, with Preview, Split and Code. It updates when the file changes. A picture (PNG, JPEG, GIF, WebP, BMP, SVG) clicked in Files opens in the same pane, fitted, without the Preview, Split and Code switch; on another machine it previews inside the panel. Other files preview inside the panel.
- **Pictures and code:** lines that hold only pictures become a wrapping row (badges, screenshots). Fenced blocks sit on `#272822` in Monokai colors. A click on a picture opens it in a dialog at 90% of the window, fitted; another click shows its real size. A picture that links somewhere else follows the link.
- **Editing:** **Edit** floats over the top right corner and switches Preview to Split. Cancel and Save (`cmd-s`) then take a row above the text. A file changed on disk is not overwritten.
- **Commit** runs `git add -A` and then `git commit`: it takes every change in the repository. `cmd-enter` does the same.
- **Usage** is read every 30 seconds while the window is visible. From 80% a bar turns orange. After a limit resets it says "No data" until the agent reports again.

## Built from

**The layout** (`layouts/glass-monokai.json`): a root row with `window_blur`, `terminal_opacity: 0`, `titlebar: "none"` and `traffic_lights: [22, 26]`.

```
row root
├── column sidebar
│   ├── sidebar-top       gm-sidebar  part: top
│   ├── spaces            gm-sidebar  part: spaces
│   └── sidebar-footer    gm-sidebar  part: foot
└── column work
    ├── row bar
    │   ├── tabs          gm-tabs     part: tabs
    │   └── panel-tabs    gm-tabs     part: panels
    ├── row work-body
    │   ├── main          the active tab; pane header: gm-pane
    │   └── column panel  stack panel-body: gm-files, gm-changes, gm-usage
    └── status            gm-status
```

It has its own colors: `theme` is `graphite` and `colors` replaces every one of its values, the 16 terminal colors too. No theme file is needed.

**The mods:**

| Mod | Draws | Started from |
| --- | --- | --- |
| `gm-sidebar` | the left column | `sheet-side`, `spaces` |
| `gm-tabs` | tabs, the run control and panel buttons | `sheet-tabs` |
| `gm-pane` | pane headers and the viewer's header | `sheet-pane` |
| `gm-files`, `gm-changes` | the panels | `files`, `changes` |
| `gm-status` | the status bar | `workspace-status` |
| `gm-usage`, `gm-md`, `gm-agents` | Usage, the Markdown viewer, the Overview | new |

**Shipped mods it uses:** `confirm`, `menu`, `new-menu`, `machine-add` and `worktree` for dialogs and menus; icons from `workspace-chrome`, `pane` and `tabs`; the logo in `frame/welcome`.

**Data:** `agents()`, `terminals()`, `spaces()`, `panes()`, `focused()`, `layout()`, `keys()`, `theme()`, and shared state for the space colors, the viewer's file per tab (`gm-md.tabs`) and its mode (`gm-md.mode`).

**Commands:** `space.select`, `space.move`, `tab.select`, `tab.move`, `tab.rename`, `tab.close`, `pane.focus`, `pane.split`, `pane.zoom`, `pane.close`, `agent.focus`, `terminal.peek`, `terminal.pin`, `layout.show`, `layout.hide`, `layout.select`, `layout.resize`, `app.palette`, `app.settings`. The viewer opens its picture dialog with `openOverlay` and saves with `writeTextFile`.

**Programs:** `git`; `hc` for machines and pins; `sh`, `find`, `grep` and `base64` to list, count and preview files; `open` for web links; `curl` for web pictures. `gm-usage/usage.sh` needs `jq` and reads `~/.claude/usage.json` and the newest logs in `~/.codex/sessions`.

## Watch out

- **Running services are read from terminal labels** (`glass.launch`, `glass.state`), which each sets on itself with `hc label`, so they survive a mod reload.
- **`hc run` puts each terminal in its own tab**, so panes are made with `pane.split`, one at a time.
- **The shell runs with `+m`**, or zsh complains about the terminal's process group when the command ends.
- **The launch file is read every 3 seconds**; the run control needs `sh`.
- **Claude's usage needs a step outside Herdr.** Claude Code gives its limits only to a statusline script, which has to write `~/.claude/usage.json` as `{ updated_at, five_hour, seven_day }`, the last two with `used_percentage` and `resets_at` in epoch seconds. Without it the Claude card says "No data".
- **A mod can't import another mod's files.** `open.js` is the same in `gm-md`, `gm-pane`, `gm-files` and `gm-changes`; `overview.js` in `gm-agents`, `gm-sidebar` and `gm-status`; `sidebar.js` in `gm-sidebar` and `gm-tabs`. Change every copy together.
- **Renaming a mod** means renaming its `mods/gm-…/` paths and the `mod` names in the layout and in `openOverlay` calls.
- **Keep the terminal background transparent** (`terminal_opacity: 0`, `background` and `canvas` ending in `00`) but `popover` solid, or menus can't be read.
- **Don't add a margin for the hidden sidebar.** The window's padding is already there; a second one moves the tabs' border.
- **`window()` has no size.** Use `globalThis.window.viewport_size()` while rendering, divided by `settings().zoom`.
- **The viewer's pane has no folder.** Files and Changes must use the folder it was opened from, or they go blank when it has the focus.
- **On another machine**, the viewer reads its file every 5 seconds, shows web pictures only and can't edit.
- **TextView draws no pictures and can't recolor code**, so the viewer cuts the file into text, code and picture blocks.
- **Web pictures** are limited to 40 per file and 5 MB each, kept for a day, and asking for them tells their server.
- **Closing the pane discards unsaved edits** without asking.
- **Limits:** 500 entries per folder and 5,000 in all in Files; 200 search results; 2,000,000 characters in the viewer; 60 Monokai code blocks per file, each up to 520px high.
- **Only tried on macOS.** `usage.sh` and the viewer's pictures need `sh`, so they won't work on plain Windows.

## Done when

- `herdr-app check` passes for the nine mods, and `herdr-app status` shows no errors with the layout open.
- A workspace with agents is a colored card with its branch; one with worktrees shows both subtitles, one without shows neither.
- An agent that asks something gets its "Needs you" pill, and the Agents button and the status bar count it.
- The Agents button opens the Overview and a card takes you to its agent.
- A project with two services in `.herdr/launch.json` runs them side by side in a `Run` tab, the badge counts them, and Stop leaves no process behind.
- Files, Changes and Usage open one at a time, and pressing the open one closes it.
- The README button opens the viewer, and Preview, Split and Code change it.
- Badges show as pictures, a fenced block is in Monokai, and a click on a screenshot enlarges it.
- Edit, change a line and Save: the file on disk has the change.
- Hiding the sidebar leaves the tabs' border 10px from the window's edge.
- Switching to another layout and back works.
