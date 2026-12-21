# Glass Monokai

A translucent [Herdr](https://herdr.dev) layout in Monokai colors. Every area is its own rounded box, and every workspace is a colored card with its agents and worktrees inside.

![Glass Monokai](glass-monokai/preview.png)

- **Workspaces as cards.** Each has its color, its current branch, and its agents. With worktrees, they get their own list under the agents.
- **Agents overview.** One button opens a board: Needs you, Working, Done, Idle.
- **Side panel.** Files with search and Git marks, Changes with diffs and commit, and Usage with your Claude Code and Codex limits.
- **Markdown viewer.** Opens beside the terminal as Preview, Split or Code.

Made with Herdr 0.1.21 on macOS. Not tested on Windows or Linux.

## Install

Ask your agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: github.com/Nelkit/herdr-glass-monokai/tree/main/glass-monokai
```

Or by hand (`cp -n` never overwrites your files):

```sh
git clone https://github.com/Nelkit/herdr-glass-monokai
cd herdr-glass-monokai/glass-monokai
cp -n layouts/glass-monokai.json ~/.config/herdr-app/layouts/
cp -Rn mods/gm-* ~/.config/herdr-app/mods/
herdr-app do layout.switch --name glass-monokai
```

`ctrl-shift-l` switches back to your other layouts. To remove it, switch to another layout and delete `layouts/glass-monokai.json` and the `mods/gm-*` folders.

## Usage panel

It needs `jq`. Codex works without setup: its limits are read from the session logs in `~/.codex/sessions`.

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

## Optional keys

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

## What the mods run

Mods are code, so here is what these do on your computer:

- **Programs:** `git` (status, diffs, branches, and `add` and `commit` when you press Commit), `hc`, and small `sh`, `find`, `grep` and `base64` calls to list and preview files.
- **Files they read outside their folders:** the folders of your workspaces, `~/.claude/usage.json` and `~/.codex/sessions`.
- **Files they write:** image previews, in Herdr's own `data/` folder.
- **Network:** no requests of their own. Workspaces on other machines go through Herdr, and web links in Markdown open in your browser.

**Commit** stages and commits every change in the repository, not a selection.

## Credits

- [Herdr](https://github.com/herdrdev/herdr-app) (Apache-2.0): most mods started from the ones it ships.
- [Huntaway](https://github.com/Hon-Lu/herdr-threads/tree/main/herdr-huntaway) by Hon-Lu (Apache-2.0): inspiration for the Markdown viewer and the file explorer.
- [Agent Deck](https://github.com/zztalker/herdr-agent-deck/tree/main/agent-deck) by zztalker (Apache-2.0): inspiration for the Agents overview.
- [Monokai for Herdr](https://github.com/pedroparra/herdr-monokai) by Pedro J. Parra (Apache-2.0): inspiration for the palette.
- Monokai was created by [Wimer Hazenberg](https://monokai.pro/history) in 2006. This layout is not affiliated with or endorsed by Monokai or Monokai Pro.
- Icons from [Lucide](https://lucide.dev) (ISC).

## License

[Apache-2.0](LICENSE). [NOTICE](NOTICE) lists what comes from where.
