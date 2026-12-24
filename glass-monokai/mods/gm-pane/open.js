// Opening Markdown files and pictures beside the terminals. One viewer per tab: `gm-md.tabs` maps a tab to the
// file it shows, so Files, the pane headers and the viewer all agree on it.
// A mod can't import another mod's files: gm-pane, gm-files, gm-changes and gm-tabs carry this same file. Change all five together.
import { panes, run, setShared, shared } from "herdr";

const TABS = "gm-md.tabs", MODE = "gm-md.mode";
// Splits asked for but not on screen yet, by tab: a second click must not open a second viewer.
const opening = globalThis[Symbol.for("gm-md.opening")] ??= new Map();

export const isMarkdown = path => /\.(md|markdown|mdown|mkdn?|mdx)$/i.test(path);
// Pictures the viewer can draw.
export const isImage = path => /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(path);
export const docOf = tab => shared(TABS)?.[tab] ?? null;
export const viewerOf = tab => panes().find(p => p.tab === tab && p.mod === "gm-md") ?? null;
// A viewer has no folder of its own: panels keep showing the one it was opened from.
export const docFolder = pane => pane?.mod === "gm-md" ? docOf(pane.tab)?.cwd ?? null : null;

export const MODES = ["preview", "split", "code"];
export const viewMode = () => MODES.includes(shared(MODE)) ? shared(MODE) : "preview";
export const setViewMode = mode => setShared(MODE, mode);

// `file` is an absolute path on machine `on` (null: this computer).
export function openDoc({ tab, pane, file, on = null, cwd = null }) {
  if (!tab) return;
  const live = new Set(panes().filter(p => p.mod === "gm-md").map(p => p.tab));
  const kept = Object.entries(shared(TABS) ?? {}).filter(([id]) => live.has(id));
  setShared(TABS, { ...Object.fromEntries(kept), [tab]: { file, on, cwd } });
  const viewer = viewerOf(tab);
  if (viewer) { opening.delete(tab); return; }
  if (Date.now() - (opening.get(tab) ?? 0) < 1500) return;
  opening.set(tab, Date.now());
  run("pane.split", { direction: "right", ...(pane ? { pane } : {}), mod: "gm-md", props: { tab, file, on, cwd } });
}
