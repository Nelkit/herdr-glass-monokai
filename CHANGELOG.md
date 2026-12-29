# Changelog

All notable changes to Glass Monokai. Versions follow [Semantic Versioning](https://semver.org): while the layout is on `0.x`, a change that breaks an existing install raises the middle number.

## [0.6.1] - 2026-12-29

Made with Herdr 0.1.21 on macOS.

### Fixed

- Opening a second Markdown file with the viewer already open no longer leaves it on "Loading…".

## [0.6.0] - 2026-12-25

Made with Herdr 0.1.21 on macOS.

### Added

- The command palette (`cmd-t`) can open the space's folder in Finder, show the Agents board, toggle the Files, Changes and Usage panels, and open the project's `README.md`.

### Fixed

- The tab bar no longer flickers in a narrow window. One counter replaces the two arrows and the run control drops the service name.

## [0.5.0] - 2026-12-22

Made with Herdr 0.1.21 on macOS.

### Added

- Sub-agents that run inside Claude Code or Pi show as branches under their agent, with optional hooks and an extension. The Codex hooks are included but untested.
- The Agents board names the sub-agents at work on each card.
- `cmd-x` asks before it closes a tab. Add the key from `mods/gm-tabs/keys.json` to your `keys.json`.

### Changed

- Clicking a workspace's folder icon folds or unfolds it without opening the workspace.
- The open workspace has a thicker border.
- Three or more services are tiled in a grid instead of side by side.
- The `Run` tab moves to the end of the tabs.

### Fixed

- Switching workspaces no longer shows "This view could not be re-rendered" in the tab bar.

## [0.4.0] - 2026-12-22

Made with Herdr 0.1.21 on macOS.

### Added

- A sort button in the sidebar: Most recent, Alphabetical or Unsorted.

### Changed

- Workspaces are ordered by recent work, from their agents and their git changes, unless you pick another order.
- The sidebar button moved to the Workspaces heading, and New space sits beside its title.
- The Agents button has a bot icon.
- A larger Herdr logo and search field.
- The folded sidebar keeps the Agents button and lists workspaces as the open one does: same order, folders and folded worktrees.
- A workspace's folder is drawn open while it shows its agents or worktrees.

### Fixed

- Folding a workspace hides its worktrees too.

## [0.3.0] - 2026-12-22

Made with Herdr 0.1.21 on macOS.

### Added

- Run and stop a project's services from the tab bar, read from `.herdr/launch.json` or `.vscode/launch.json`.

### Changed

- New gallery preview image.

## [0.2.0] - 2026-12-22

Made with Herdr 0.1.21 on macOS.

### Added

- Badges and pictures in the Markdown viewer. Web pictures are fetched with `curl`.
- Monokai code blocks in the preview.
- A larger view of a picture on click.
- Editing and saving Markdown files.
- Pictures clicked in Files open in a pane.

## [0.1.0] - 2026-12-22

Made with Herdr 0.1.21 on macOS.

### Added

- First release of the Glass Monokai layout.

[0.6.1]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Nelkit/herdr-glass-monokai/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Nelkit/herdr-glass-monokai/releases/tag/v0.1.0
