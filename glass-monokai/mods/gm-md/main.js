// Markdown viewer and editor: a pane beside the terminal, as Preview, Split or Code. It also shows a
// picture opened from Files. gm-pane draws its header.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState, TextView } from "gpui-base";
import { checking, closeOverlay, exec, notify, openOverlay, props, readTextFile, setShared, settings, shared, theme, watchFolder, window, writeTextFile } from "herdr";
import { blocks } from "./blocks.js";
import { cacheImage, cacheWebImage } from "./images.js";
import { docOf, isImage, isMarkdown, openDoc, setViewMode, viewMode, viewerOf } from "./open.js";

const MAX = 2000000; // Characters shown.
const LONG = 200000; // Beyond this the text scrolls in its own view, which only draws what's visible.
const PAD = 22, COLUMN = 860;
const CODE_LINE = 20, CODE_PAD = 10, MAX_CODE_VIEWS = 60, MAX_WEB_IMAGES = 40;
const LANGS = { sh: "bash", shell: "bash", zsh: "bash", console: "bash", js: "javascript", jsx: "javascript", ts: "typescript", py: "python", rs: "rust", rb: "ruby", yml: "yaml" };
const SYNTAX = {
  heading: "#ff4f8b", strong: "#fd971f", emphasis: "#e6db74", code: "#e6db74", quote: "#a09b84", list: "#ff4f8b", link: "#66d9ef",
  keyword: "#ff4f8b", string: "#e6db74", comment: "#a09b84", function: "#a6e22e", type: "#66d9ef", number: "#b491ff", constant: "#b491ff",
};
const dirOf = path => path.slice(0, path.lastIndexOf("/")) || "/";

// "../docs/a%20b.md#top" from a document's folder -> an absolute path.
function resolve(dir, link) {
  let path = link.split(/[?#]/)[0];
  try { path = decodeURIComponent(path); } catch {}
  const parts = [];
  for (const part of (path.startsWith("/") ? path : `${dir}/${path}`).split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return `/${parts.join("/")}`;
}

export default class Markdown extends View {
  init(_props, cx) {
    this.given = props() ?? {};
    // Opened as a dialog to look at one picture: nothing to read or watch.
    if (this.given.zoom) { this.actual = false; return; }
    this.blocks = [];
    this.editing = false; this.stale = false; this.saving = false; this.views = new Map(); this.handle = cx.focus_handle();
    if (checking()) return;
    // Opened some other way than openDoc: tell the header and Files what it shows.
    if (!docOf(this.given.tab) && this.given.tab && this.given.file) setShared("gm-md.tabs", { ...shared("gm-md.tabs"), [this.given.tab]: { file: this.given.file, on: this.given.on ?? null, cwd: this.given.cwd ?? null } });
    this.follow(cx);
    // Another file for this tab. Not from render: its cx expires before the file is read.
    cx.timer.every(200, cx => this.follow(cx));
    // Another machine's folders can't be watched, so its file is read again now and then.
    cx.timer.every(5000, cx => { if (this.doc?.on && window()?.visible) this.load(cx); });
  }

  // The tab's file, or the one this pane was saved with.
  want() {
    const doc = docOf(this.given.tab);
    return doc?.file ? doc : this.given.file ? this.given : null;
  }

  follow(cx) {
    const doc = this.want();
    if (doc?.file === this.doc?.file && (doc?.on ?? null) === (this.doc?.on ?? null)) return;
    // Unsaved text is never dropped: the other file opens after Save or Cancel.
    if (this.dirty()) return;
    this.editing = false; this.stale = false;
    this.releaseViews();
    this.watching?.cancel();
    this.watching = null;
    this.doc = doc; this.text = null; this.disk = null; this.error = null; this.blocks = []; this.photo = null; this.actual = false;
    this.code?.release(); this.code = null;
    cx.notify();
    if (!doc) return;
    this.load(cx);
    if (!doc.on) this.watch(doc, cx);
  }

  watch(doc, cx) {
    cx.spawn(async cx => {
      try {
        while (this.doc === doc) {
          this.watching = watchFolder(dirOf(doc.file));
          const paths = await this.watching;
          if (this.doc !== doc) return;
          if (!paths.length) continue;
          await cx.sleep(120); // An editor's save can arrive as several changes.
          await this.load(cx);
        }
      } catch { /* The folder is gone, or can't be watched: the text stays as last read. */ }
    });
  }

  async load(cx) {
    const doc = this.doc;
    if (!doc) return;
    if (isImage(doc.file)) return this.loadPhoto(doc, cx);
    let text = null, error = null;
    try { text = await readTextFile(doc.file, { on: doc.on }); } catch { error = "Cannot read this file"; }
    if (this.doc !== doc) return;
    if (text === null) error ??= `No ${doc.file.split("/").pop()} in this folder`;
    // The file changed under an edit: keep what was typed and say so.
    if (this.editing) {
      if (text !== this.text) { this.stale = true; cx.notify(); }
      return;
    }
    // What was read, byte for byte: saving is refused when the file no longer matches it.
    this.disk = text;
    if (text?.length > MAX) text = `${text.slice(0, MAX)}\n\n… (file truncated)`;
    if (text === this.text && error === this.error) return;
    this.text = text; this.error = error;
    if (text === null) this.blocks = [];
    else {
      if (this.code) this.code.set_value(text);
      else this.makeCode();
      this.show(text, cx);
    }
    cx.notify();
  }

  async loadPhoto(doc, cx) {
    let shown = null;
    try { shown = await cacheImage(doc.file); } catch { /* Said below. */ }
    if (this.doc !== doc) return;
    // The copy is named by its content: the same name means nothing to redraw.
    if (shown && shown.path === this.photo?.path) return;
    this.photo = shown && { ...shown, name: doc.file.split("/").pop() };
    this.error = shown ? null : "Cannot preview this image";
    cx.notify();
  }

  makeCode() {
    this.code?.release();
    const font = settings();
    this.code = EditorState.new({ language: "markdown", value: this.text, readonly: !this.editing, soft_wrap: true, folding: false,
      font_family: font.font_family, font_size: 13, syntax: SYNTAX });
    this.code.on("change", (_e, cx) => { if (this.editing) this.preparePreview(cx); });
  }

  // Cuts `text` into blocks for the preview, keeping the pictures and code views already there.
  show(text, cx) {
    const old = this.blocks;
    this.blocks = blocks(text);
    for (const b of this.blocks) {
      for (const image of b.images ?? []) image.shown = old.flatMap(o => o.images ?? []).find(o => o.src === image.src)?.shown;
    }
    const used = new Set();
    let views = 0;
    for (const b of this.blocks) {
      if (b.code === undefined || views >= MAX_CODE_VIEWS) continue;
      const key = `${views++}\n${b.lang}\n${b.code}`;
      used.add(key);
      let view = this.views.get(key);
      if (!view) {
        view = EditorState.new({ language: LANGS[b.lang] ?? (b.lang || "txt"), value: b.code, readonly: true, line_numbers: false,
          folding: false, soft_wrap: false, font_family: settings().font_family, font_size: 12.5, syntax: SYNTAX });
        this.views.set(key, view);
      }
      b.view = view;
    }
    for (const [key, view] of this.views) if (!used.has(key)) { view.release(); this.views.delete(key); }
    this.pictures(this.blocks, this.doc, cx);
  }

  releaseViews() {
    for (const view of this.views.values()) view.release();
    this.views.clear();
  }

  // While editing, the preview follows once the typing pauses.
  preparePreview(cx) {
    cx.notify();
    const turn = this.turn = (this.turn ?? 0) + 1;
    cx.spawn(async cx => {
      await cx.sleep(300);
      if (this.turn !== turn || !this.editing) return;
      this.show(this.code.value(), cx);
      cx.notify();
    });
  }

  pictures(list, doc, cx) {
    const wanted = list.flatMap(b => b.images ?? []).filter(i => !i.shown);
    let web = 0;
    for (const image of wanted) {
      cx.spawn(async cx => {
        let shown = null;
        try {
          if (/^https?:\/\//i.test(image.src)) shown = web++ < MAX_WEB_IMAGES ? await cacheWebImage(image.src) : null;
          else if (!doc.on) shown = await cacheImage(resolve(dirOf(doc.file), image.src));
        } catch { /* Shown as a link instead. */ }
        if (this.blocks !== list) return;
        image.shown = shown; image.missing = !shown;
        cx.notify();
      });
    }
  }

  // The editor works with "\n": give the file back its own line endings and BOM.
  typed() {
    let text = this.code.value().replace(/\r\n?/g, "\n");
    if (this.disk.includes("\r\n")) text = text.replace(/\n/g, "\r\n");
    return this.disk.startsWith("\uFEFF") && !text.startsWith("\uFEFF") ? `\uFEFF${text}` : text;
  }

  dirty() { return Boolean(this.editing && this.code && this.typed() !== this.disk); }

  // Only a whole file on this computer: writeTextFile has no way to another machine.
  canEdit() { return Boolean(this.doc && !this.doc.on && typeof this.disk === "string" && this.disk === this.text); }

  edit(cx) {
    if (!this.canEdit()) return;
    if (viewMode() === "preview") { this.viewBefore = "preview"; setViewMode("split"); }
    this.editing = true; this.makeCode(); this.code.focus(); cx.notify();
  }

  leave(cx) {
    this.editing = false; this.stale = false;
    if (this.viewBefore) { setViewMode(this.viewBefore); this.viewBefore = null; }
    this.text = null;
    this.code?.release(); this.code = null;
    // A click's cx expires too: read in a task, which has its own.
    cx.spawn(async cx => { this.follow(cx); await this.load(cx); });
    cx.notify();
  }

  save(cx) {
    if (!this.editing || this.saving) return;
    const doc = this.doc, next = this.typed();
    this.saving = true; cx.notify();
    cx.spawn(async cx => {
      try {
        await writeTextFile(doc.file, next, this.disk);
        this.saving = false;
        this.disk = next;
        this.leave(cx);
      } catch (error) {
        this.saving = false;
        this.stale = true;
        notify({ title: "Not saved", level: "warning",
          body: /changed/i.test(String(error)) ? "The file changed on disk. Cancel loads it as it is now." : String(error) });
        cx.notify();
      }
    });
  }

  // Links to other Markdown files open here; the web, in the browser.
  link(url) {
    const doc = this.doc;
    if (/^(https?|mailto):/i.test(url)) {
      const mac = window()?.platform === "macos", windows = window()?.platform === "windows";
      exec(mac ? "open" : windows ? "explorer" : "xdg-open", [url]).catch(() => {});
      return;
    }
    const path = url.replace(/^file:\/\//i, "");
    if (!path || path.startsWith("#") || !isMarkdown(path.split(/[?#]/)[0])) return;
    openDoc({ tab: this.given.tab, file: resolve(dirOf(doc.file), path), on: doc.on ?? null, cwd: doc.cwd ?? null });
  }

  prose(id, text) {
    return TextView.markdown(id, text).selectable(true).on_link_click(url => this.link(url)).text_size(13.5);
  }

  // A click enlarges a picture; one that links somewhere else follows its link instead.
  picture(t, pic, id) {
    const follows = Boolean(pic.href) && !/\.(png|jpe?g|gif|webp|bmp|svg)(?:[?#]|$)/i.test(pic.href);
    const open = follows ? pic.href : pic.shown ? null : pic.href ?? (/^https?:/i.test(pic.src) ? pic.src : null);
    const box = div().id(id).flex_none().max_w_full()
      .when(Boolean(open), el => el.cursor_pointer().tooltip(open).on_click(() => this.link(open)))
      .when(!open && Boolean(pic.shown), el => el.cursor_pointer().tooltip("Enlarge").on_click(() => this.enlarge(pic)));
    if (!pic.shown) {
      return box.text_size(12).text_color(open ? t.accent : t.dim)
        .child(pic.missing ? pic.alt || pic.src.split(/[?#]/)[0].split("/").pop() : "Loading…");
    }
    const room = Math.max(40, Math.min(COLUMN, (this.width ?? COLUMN) - PAD * 2)), size = pic.shown.size;
    if (!size) return box.child(image(pic.shown.path).max_w(room));
    const wanted = pic.width ?? size.w, width = Math.min(wanted, room);
    return box.child(image(pic.shown.path).w(Math.round(width)).h(Math.round(size.h * width / size.w)).flex_none());
  }

  enlarge(pic) {
    openOverlay({ mod: "gm-md", kind: "dialog", width: 0.9, height: 0.9, frame: "none",
      props: { zoom: { path: pic.shown.path, size: pic.shown.size, name: pic.alt || pic.src.split(/[?#]/)[0].split("/").pop() } } });
  }

  // A picture fitted to the dialog or the pane; a click switches to its real size, scrolling.
  lightbox(t, { path, size, name }, close) {
    const box = this.box, vector = path.endsWith(".svg");
    // Small vector pictures stay sharp when enlarged; photos never grow past their pixels.
    const fit = size && box ? Math.min((box.width - 32) / size.w, (box.height - 32) / size.h, vector ? 4 : 1) : 1;
    const scale = this.actual ? (vector ? Math.max(2, fit * 2) : 1) : fit;
    const picture = size ? image(path).w(Math.round(size.w * scale)).h(Math.round(size.h * scale)).flex_none() : image(path).max_w_full();
    return v_flex().id("gm-md-zoom").size_full().min_h(0).overflow_hidden().rounded(12).border_1().border_color(t.border).bg(t.popover).when(!close, el => el.border_0().bg(t.background)).text_color(t.foreground)
      .child(h_flex().h(40).flex_none().pl(16).pr(10).gap(10).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(name))
        .when(Boolean(size), el => el.child(div().flex_none().text_size(12).text_color(t.dim).child(`${size.w} × ${size.h} · ${Math.round(scale * 100)}%`)))
        .when(Boolean(close), el => el.child(div().id("md-zoom-close").flex_none().px(10).h(24).flex().items_center().rounded(6).cursor_pointer().text_size(12).text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(close).child("Close"))))
      .child(div().flex_1().min_h(0).on_size_change((next, cx) => { if (next.width !== box?.width || next.height !== box?.height) { this.box = next; cx.notify(); } })
        .child(div().id("md-zoom-scroll").size_full().overflow_scroll()
          .child(h_flex().min_w_full().min_h_full().when(Boolean(size), el => el.w(Math.max(box?.width ?? 0, Math.round(size.w * scale) + 32))).items_center().justify_center().p(16)
            .child(div().id("md-zoom-picture").flex_none().cursor_pointer()
              .on_click((_e, cx) => { this.actual = !this.actual; cx.notify(); }).child(picture)))));
  }

  codeBlock(t, b, i) {
    const height = Math.max(1, b.code.split("\n").length) * CODE_LINE + CODE_PAD * 2;
    const box = v_flex().w_full().flex_none().rounded(8).border_1().border_color(t.border).bg("#272822").overflow_hidden();
    // Past the limit of code views, the Markdown view draws it.
    if (!b.view) return this.prose(`md-code-${i}`, `\`\`\`\`${b.lang}\n${b.code}\n\`\`\`\``).w_full();
    return box.child(div().w_full().h(Math.min(height, 520)).p(CODE_PAD / 2)
      .child(Editor.new(b.view).font_family(settings().font_family).text_size(12.5).size_full()));
  }

  block(t, b, i) {
    if (b.code !== undefined) return this.codeBlock(t, b, i);
    if (b.text !== undefined) return this.prose(`md-text-${i}`, b.text).w_full();
    return h_flex().w_full().flex_wrap().gap(6).items_center().when(b.center, el => el.justify_center())
      .children(b.images.map((image, j) => this.picture(t, image, `md-image-${i}-${j}`)));
  }

  preview(t) {
    const pane = v_flex().id("md-preview").flex_1().min_w(0).min_h(0)
      .on_size_change(({ width }, cx) => { if (width !== this.width) { this.width = width; cx.notify(); } });
    if (this.text.length > LONG) return pane.child(this.prose("md-long", this.text).scrollable(true).flex_1().min_h(0).p(PAD));
    return pane.child(v_flex().id("md-scroll").flex_1().min_h(0).overflow_y_scrollbar()
      .child(v_flex().w_full().max_w(COLUMN + PAD * 2).mx_auto().p(PAD).gap(12)
        .children(this.blocks.map((b, i) => this.block(t, b, i)))));
  }

  source() {
    return div().id("md-code").flex_1().min_w(0).min_h(0)
      .child(Editor.new(this.code).font_family(settings().font_family).text_size(13).size_full());
  }

  // Edit floats over the top right corner; while editing, Cancel and Save take a row of their own, off the text.
  tools(t) {
    if (!this.editing && !this.canEdit()) return null;
    const button = (id, label, onClick, primary) => h_flex().id(id).h(24).px(10).items_center().rounded(6).cursor_pointer()
      .text_size(12).font_medium().text_color(primary ? t.solid_foreground : t.muted).when(primary, el => el.bg(t.solid))
      .hover(s => primary ? s.opacity(0.9) : s.bg(t.hover).text_color(t.foreground)).on_click(onClick).child(label);
    const bar = h_flex().p(2).gap(4).items_center().rounded(8).border_1().border_color(t.border).bg(t.popover);
    if (!this.editing) return bar.absolute().top(8).right(14).child(button("md-edit", "Edit", (_e, cx) => this.edit(cx)));
    const other = this.want()?.file !== this.doc.file;
    const note = this.stale ? "Changed on disk" : other ? "Save or cancel to open the other file" : this.dirty() ? "Unsaved changes" : "";
    return h_flex().flex_none().px(10).py(6).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(this.stale ? t.blocked : t.dim).child(note))
      .child(button("md-cancel", "Cancel", (_e, cx) => this.leave(cx)))
      .child(button("md-save", this.saving ? "Saving…" : "Save", (_e, cx) => this.save(cx), true));
  }

  render(cx) {
    if (this.given.zoom) return this.lightbox(theme(), this.given.zoom, () => closeOverlay(this.given.overlay));
    const t = theme(), mode = viewMode();
    const root = v_flex().id("gm-md").size_full().min_h(0).overflow_hidden().relative().text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (this.editing && (e.keystroke === "cmd-s" || e.keystroke === "ctrl-s")) { cx.stop_propagation(); this.save(cx); }
      });
    if (this.photo) return root.child(this.lightbox(t, this.photo));
    if (this.text === null || this.text === undefined) return root.child(div().p(PAD).text_color(t.dim).child(this.error ?? (this.doc ? "Loading…" : "No file")));
    const tools = this.tools(t);
    let body;
    if (mode === "preview") body = this.preview(t);
    else if (mode === "code") body = this.source();
    else {
      // Side by side when the pane has the whole tab, else one above the other.
      const wide = Boolean(viewerOf(this.given.tab)?.zoomed);
      body = (wide ? h_flex().items_stretch() : v_flex()).size_full().min_h(0)
        .child(this.source())
        .child(div().flex_none().bg(t.border).when(wide, el => el.w(1).h_full()).when(!wide, el => el.h(1).w_full()))
        .child(this.preview(t));
    }
    // The toolbar comes first while editing, and last (on top) when it floats.
    if (this.editing) return root.child(tools).child(div().flex().flex_col().flex_1().min_h(0).child(body));
    return root.child(body).when(Boolean(tools), el => el.child(tools));
  }
}
