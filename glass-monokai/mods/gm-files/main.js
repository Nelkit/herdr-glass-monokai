// Modified from Herdr's shipped "files" mod (Apache-2.0). See NOTICE.
// A lazy file browser for the focused pane's folder, with bounded read-only previews.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, Input, InputState } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, watchFolder, appHome, theme, settings, window, props, run } from "herdr";
import { docFolder, docOf, isImage, isMarkdown, openDoc, viewerOf } from "./open.js";
import * as fs from "fs/promises";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || docFolder(pane) || f?.cwd || space?.folder, on, space: space?.id };
}
const key = () => JSON.stringify(location());
const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const IMAGES = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "tif", "tiff"]);
// The panel's own header: title, a quiet note beside it, and a button that closes the panel.
const panelHead = (t, title, note) => h_flex().h(42).flex_none().pl(16).pr(10).gap(8).items_center().border_b(1).border_color(t.border)
  .child(div().flex_none().text_size(13).font_semibold().child(title))
  .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(note ?? ""))
  .child(h_flex().id("panel-close").size(26).flex_none().items_center().justify_center().rounded(7).cursor_pointer()
    .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Close panel")
    .on_click(() => run("layout.hide", { id: "panel" })).child(svg("mods/workspace-chrome/x.svg").size(14)));
// Folders take the palette's colors by name, and what's inside keeps its top folder's color.
const HUES = ["#66d9ef", "#b491ff", "#fd971f", "#a6e22e", "#e6db74", "#ff4f8b"];
const hueOf = path => { let n = 0; for (const c of path.split("/")[0]) n = (n * 31 + c.codePointAt(0)) >>> 0; return HUES[n % HUES.length]; };
const markColor = (t, mark) => mark === "U" || mark === "A" ? t.ansi2 : mark === "M" ? t.ansi3 : t.ansi1;
const FOUND = 200; // Search results shown.
const PER_FOLDER = 500, TOTAL = 5000;

// The cache is hidden (a dot folder) so saving preview images never reloads the mod.
function cachePath(name) { return `${appHome()}/data/.files-plus-cache/${name}`; }
function keyHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36) + "-" + text.length.toString(36);
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64Bytes(text) {
  const out = []; let acc = 0, bits = 0;
  for (const ch of text) {
    const v = B64.indexOf(ch);
    if (v < 0) continue;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
  }
  return new Uint8Array(out);
}
// Natural pixel size of an image, read straight from the bytes we already decoded.
function imageSize(b) {
  const u8 = i => b[i], u16le = i => b[i] | (b[i + 1] << 8), u16be = i => (b[i] << 8) | b[i + 1];
  const u32be = i => (u16be(i) * 0x10000 + u16be(i + 2)) >>> 0, u32le = i => (u16le(i) | (u16le(i + 2) << 16)) >>> 0;
  try {
    if (u8(0) === 0x89 && u8(1) === 0x50 && u8(2) === 0x4e) return { w: u32be(16), h: u32be(20) }; // PNG
    if (u8(0) === 0x47 && u8(1) === 0x49) return { w: u16le(6), h: u16le(8) }; // GIF
    if (u8(0) === 0x42 && u8(1) === 0x4d) return { w: Math.abs((u16le(18) | (u16le(20) << 16)) << 0), h: Math.abs((u16le(22) | (u16le(24) << 16)) << 0) }; // BMP
    if (u8(0) === 0xff && u8(1) === 0xd8) { // JPEG: walk the markers to a frame header
      let i = 2;
      while (i + 9 < b.length) {
        if (u8(i) !== 0xff) { i++; continue; }
        const m = u8(i + 1);
        if (m === 0xd8 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: u16be(i + 7), h: u16be(i + 5) };
        i += 2 + u16be(i + 2);
      }
    }
    if (u32le(0) === 0x46464952 && u32le(8) === 0x50424557) { // RIFF….WEBP
      const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (chunk === "VP8 ") return { w: u16le(26) & 0x3fff, h: u16le(28) & 0x3fff };
      if (chunk === "VP8L") { const bits = u32le(21); return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 }; }
      if (chunk === "VP8X") return { w: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1, h: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1 };
    }
  } catch {}
  return null;
}
async function pruneCache() {
  try {
    const dir = cachePath(""), names = await fs.readdir(dir);
    if (names.length <= 48) return;
    const stats = await Promise.all(names.map(async n => ({ n, t: (await fs.stat(`${dir}/${n}`).catch(() => null))?.mtimeMs ?? 0 })));
    stats.sort((a, b) => b.t - a.t);
    for (const { n } of stats.slice(48)) await fs.unlink(`${dir}/${n}`).catch(() => {});
  } catch {}
}

async function directory(path, on) {
  const windowsDirectory = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // Links keep directory attributes even when dangling; check their target.
    // Other reparse points (OneDrive's folders) have no LinkType and are folders.
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + path.replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows" && !settings()?.wsl) return windowsDirectory();
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try { r = await exec("sh", ["-c", script, "files", path], { on }); }
  catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.query = "";
    this.search = InputState.new({ placeholder: "Search files" });
    this.search.on("change", (_e, cx) => {
      this.query = this.search.value().trim().toLowerCase();
      if (this.query) this.index(cx);
      cx.notify();
    });
    this.search.on("focus", (_e, cx) => { this.searching = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { this.searching = false; cx.notify(); });
    this.refresh(cx);
    const open = props()?.file;
    if (open) this.show(open, cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const entries = await directory(path ? under(root, path) : root, on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, file: this.file });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.marks = {}; this.show(null); this.error = null; this.limited = false;
      this.git = null; this.paths = null; this.query = ""; this.search.set_value("");
      this.loading = false;
      if (saved?.file) this.show(saved.file, cx);
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        const marks = {};
        let git = null;
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const root = top.stdout.trim();
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            // U is a new, untracked file; C a merge conflict.
            const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
            marks[under(root, entry.slice(3))] = conflict ? "C" : xy === "??" ? "U" : xy.includes("A") ? "A" : xy.includes("D") ? "D" : "M";
          }
          const [branch, ahead] = await Promise.all([
            exec("git", ["branch", "--show-current"], { cwd: root, on }),
            exec("git", ["rev-list", "--count", "@{upstream}..HEAD"], { cwd: root, on }), // Fails with no upstream.
          ]);
          if (!this.current(context)) return;
          git = { branch: branch.stdout.trim() || "detached", ahead: ahead.code === 0 ? Number(ahead.stdout) || 0 : 0 };
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        // Folders holding a change get a dot, so a closed one still says so.
        const dirty = new Set();
        for (const path of Object.keys(marks)) for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) dirty.add(path.slice(0, at));
        if (this.query && dirtyAtListing) this.index(cx, true); // Something changed: list the files again.
        else if (dirtyAtListing) this.paths = null;
        this.marks = marks; this.dirty = dirty; this.git = git; this.error = null;
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  // Every file under the folder, for the search: what Git knows, or a bounded walk outside a repo.
  index(cx, again = false) {
    if (this.indexing || (this.paths && !again)) return;
    const context = this.context, { cwd, on } = context;
    if (!cwd) return;
    this.indexing = context;
    cx.spawn(async cx => {
      let paths = [];
      try {
        const known = await exec("git", ["--no-optional-locks", "ls-files", "-z", "-co", "--exclude-standard"], { cwd, on }).catch(() => null);
        if (known?.code === 0) paths = known.stdout.split("\0");
        else {
          const walk = await exec("find", [".", "-maxdepth", "5", "-name", ".?*", "-prune", "-o", "-type", "f", "-print"], { cwd, on, timeout: 5000 }).catch(() => null);
          paths = (walk?.stdout ?? "").split("\n").map(p => p.replace(/^\.\//, ""));
        }
      } finally {
        if (this.indexing === context) this.indexing = null;
        if (this.context === context) this.paths = [...new Set(paths.filter(Boolean))];
        else if (this.query) this.index(cx);
        cx.notify();
      }
    });
  }

  // Names that match come before paths that match.
  found() {
    const inName = [], inPath = [];
    for (const path of this.paths ?? []) {
      const low = path.toLowerCase();
      if (!low.includes(this.query)) continue;
      (low.slice(low.lastIndexOf("/") + 1).includes(this.query) ? inName : inPath).push(path);
    }
    return [...inName, ...inPath];
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  show(path, cx) {
    this.code?.release(); this.code = null; this.img = null; this.file = path; this.fileError = null;
    if (!path || !cx) return;
    const context = this.context, root = this.root, on = this.on;
    const full = path.startsWith("/") ? path : under(root, path); // props().file may be absolute.
    const ext = (path.includes(".") ? path.split(".").pop() : "").toLowerCase();
    if (IMAGES.has(ext)) {
      cx.spawn(async cx => {
        try {
          const name = `${keyHash(`${on ?? ""}\n${full}`)}.${ext}`;
          await fs.mkdir(cachePath(""), { recursive: true });
          // fs/promises may only read inside home, so read the bytes through exec everywhere.
          const r = await exec("sh", ["-c", 'base64 < "$1" | tr -d "\\n"', "files", full], { on });
          if (r.code !== 0 || !r.stdout) throw new Error(r.stderr || "Cannot read this image");
          const bytes = base64Bytes(r.stdout);
          await fs.writeFile(cachePath(name), bytes);
          pruneCache();
          if (this.file === path) { this.img = `data/.files-plus-cache/${name}`; this.imgSize = imageSize(bytes); }
        } catch { if (this.file === path) this.fileError = "Cannot preview this image"; }
        finally { cx.notify(); }
      });
      return;
    }
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(full, { on });
        if (this.file !== path || !this.current(context)) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const t = theme();
        const fileExt = path.includes(".") ? path.split(".").pop() : "txt";
        this.code = EditorState.new({ language: LANG[fileExt] ?? fileExt, readonly: true,
          value: text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : text,
          syntax: { keyword: "#ff4f8b", string: "#e6db74", comment: "#a09b84", function: "#a6e22e", type: "#66d9ef", number: "#b491ff", constant: "#b491ff" } });
      } catch { if (this.file === path && this.current(context)) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  // Markdown and this computer's pictures open beside the terminal; anything else previews in the panel.
  open(path, cx) {
    const tab = focused()?.tab;
    if ((isMarkdown(path) || (isImage(path) && !this.on)) && tab) openDoc({ tab, file: under(this.root, path), on: this.on ?? null, cwd: this.root });
    else this.show(path, cx);
    cx.notify();
  }

  line(t, { path, name, dir, mark, depth = 0, dot = false, where = "" }) {
    const color = mark ? markColor(t, mark) : dir ? t.foreground : t.muted;
    return h_flex().id(`file-${path}`).h(30).flex_none().pl(10 + depth * 16).pr(10).gap(9).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
      .when(!dir && this.shown === under(this.root, path), el => el.bg(t.selected))
      .on_click((_e, cx) => { if (dir) this.toggle(path, cx); else this.open(path, cx); })
      .child(svg(`mods/gm-files/${dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(dir ? hueOf(path) : t.dim))
      .child(div().flex_initial().min_w(40).truncate().text_color(color).child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(where))
      .when(dot, el => el.child(div().size(6).flex_none().rounded_full().bg(t.ansi3)))
      .when(Boolean(mark), el => el.child(div().flex_none().text_size(11.5).font_medium().text_color(color).child(mark)));
  }

  // How much changed in the repo, one count per kind.
  summary(t) {
    const marks = Object.values(this.marks), count = (...kinds) => marks.filter(m => kinds.includes(m)).length;
    const kinds = [["modified", count("M"), t.ansi3], ["new", count("U", "A"), t.ansi2], ["deleted", count("D"), t.ansi1], ["conflicts", count("C"), t.ansi1]].filter(k => k[1]);
    return kinds.length ? h_flex().h(24).flex_none().px(16).gap(14).items_center().text_size(12).text_color(t.muted)
      .children(kinds.map(([label, n, color]) => h_flex().gap(6).flex_none().items_center()
        .child(div().size(6).rounded_full().bg(color)).child(`${n} ${label}`))) : null;
  }

  tree(t) {
    const tab = focused()?.tab;
    this.shown = tab && viewerOf(tab) ? docOf(tab)?.file : null; // The file open in the viewer.
    const summary = this.summary(t), found = this.query ? this.found() : null;
    return v_flex().flex_1().min_h(0).pt(8)
      .when(Boolean(summary), el => el.child(summary))
      .child(h_flex().id("files-search").h(34).flex_none().mx(12).my(6).px(10).gap(8).items_center().rounded(8).border_1()
        .border_color(this.searching ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => { this.search.focus(); cx.stop_propagation(); })
        .on_key_down((e, cx) => {
          if (e.key !== "escape" || !this.searching) return;
          if (this.query) { this.query = ""; this.search.set_value(""); } else this.search.blur();
          cx.stop_propagation(); cx.notify();
        })
        .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.search).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .child(v_flex().id(found ? "files-found" : "files-tree").flex_1().min_h(0).overflow_y_scrollbar().px(8).pb(8)
        .children(found
          ? found.slice(0, FOUND).map(path => {
            const at = path.lastIndexOf("/");
            return this.line(t, { path, name: path.slice(at + 1), where: at < 0 ? "" : path.slice(0, at), mark: this.marks[under(this.root, path)] });
          })
          : this.rows("", 0, [], t))
        .when(Boolean(found) && !found.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.paths ? "No files match" : "Searching…")))
        .when(Boolean(found) && found.length > FOUND, el => el.child(div().p(8).text_size(11).text_color(t.dim).child(`${found.length - FOUND} more; type more to narrow it down`)))
        .when(!found && (Boolean(this.error) || !this.entries.get("")?.length), el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(!found && this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))));
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[under(this.root, path)];
      const full = under(this.root, path);
      out.push(this.line(t, { path, name: entry.name, dir: entry.dir, mark, depth, dot: entry.dir && !open && this.dirty?.has(full) }));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  fitImage() {
    const el = image(this.img), box = this.imgBox, dims = this.imgSize;
    if (!box || !dims?.w || !dims?.h) return el;
    const availW = Math.max(1, box.width - 24), availH = Math.max(1, box.height - 24);
    const scale = Math.min(availW / dims.w, availH / dims.h);
    return scale < 1 ? el.w(Math.floor(dims.w * scale)).h(Math.floor(dims.h * scale)) : el.w(dims.w).h(dims.h);
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme();
    const git = this.git, note = git ? `${git.branch}${git.ahead ? ` ↑${git.ahead}` : ""}` : this.root?.split(/[\\/]/).pop();
    return v_flex().id("files").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(panelHead(t, "Files", note))
      .child(this.file ? this.preview(t) : this.tree(t));
  }

  preview(t) {
    const font = settings();
    const body = this.code
      ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
      : this.img
        ? v_flex().id("files-image").flex_1().min_h(0).items_center().justify_center().overflow_hidden().p(12)
          .on_size_change((size, cx) => { if (size.width !== this.imgBox?.width || size.height !== this.imgBox?.height) { this.imgBox = size; cx.notify(); } })
          .child(this.fitImage())
        : div().p(16).text_color(t.dim).child(this.fileError || "Loading file…");
    return v_flex().flex_1().min_h(0)
      .child(h_flex().h(36).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(h_flex().id("files-back").size(26).flex_none().items_center().justify_center().rounded(7).cursor_pointer().text_color(t.muted).hover(s => s.bg(t.hover)).tooltip("Back to files")
          .on_click((_e, cx) => { this.show(null); cx.notify(); }).child(svg("mods/workspace-chrome/chevron-left.svg").size(14)))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(this.file)))
      .child(body);
  }
}
