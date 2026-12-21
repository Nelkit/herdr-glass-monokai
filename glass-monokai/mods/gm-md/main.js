// Markdown viewer: a pane beside the terminal, as Preview, Split or Code. gm-pane draws its header.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState, TextView } from "gpui-base";
import { checking, exec, props, readTextFile, setShared, settings, shared, theme, watchFolder, window } from "herdr";
import { blocks } from "./blocks.js";
import { cacheImage } from "./images.js";
import { docOf, isMarkdown, openDoc, viewMode, viewerOf } from "./open.js";

const MAX = 2000000; // Characters shown.
const LONG = 200000; // Beyond this the text scrolls in its own view, which only draws what's visible.
const PAD = 22, COLUMN = 860;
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
    this.blocks = [];
    if (checking()) return;
    // Opened some other way than openDoc: tell the header and Files what it shows.
    if (!docOf(this.given.tab) && this.given.tab && this.given.file) setShared("gm-md.tabs", { ...shared("gm-md.tabs"), [this.given.tab]: { file: this.given.file, on: this.given.on ?? null, cwd: this.given.cwd ?? null } });
    this.follow(cx);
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
    this.watching?.cancel();
    this.watching = null;
    this.doc = doc; this.text = null; this.error = null; this.blocks = [];
    this.code?.release(); this.code = null;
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
    let text = null, error = null;
    try { text = await readTextFile(doc.file, { on: doc.on }); } catch { error = "Cannot read this file"; }
    if (this.doc !== doc) return;
    if (text === null) error ??= `No ${doc.file.split("/").pop()} in this folder`;
    else if (text.length > MAX) text = `${text.slice(0, MAX)}\n\n… (file truncated)`;
    if (text === this.text && error === this.error) return;
    this.text = text; this.error = error;
    if (text === null) this.blocks = [];
    else {
      if (this.code) this.code.set_value(text);
      else {
        const font = settings();
        this.code = EditorState.new({ language: "markdown", value: text, readonly: true, soft_wrap: true, folding: false,
          font_family: font.font_family, font_size: 13, syntax: SYNTAX });
      }
      const old = this.blocks;
      this.blocks = blocks(text);
      // Pictures already shown stay up while they're read again.
      for (const b of this.blocks) if (b.src) b.shown = old.find(o => o.src === b.src)?.shown;
      this.pictures(this.blocks, doc, cx);
    }
    cx.notify();
  }

  pictures(list, doc, cx) {
    const wanted = list.filter(b => b.src);
    if (!wanted.length) return;
    cx.spawn(async cx => {
      for (const b of wanted) {
        const shown = doc.on ? null : await cacheImage(resolve(dirOf(doc.file), b.src)).catch(() => null);
        if (this.blocks !== list) return;
        b.shown = shown; b.missing = !shown;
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

  picture(t, b) {
    if (!b.shown) return div().text_size(12).text_color(t.dim).child(b.missing ? `Image not shown: ${b.alt || b.src}` : "Loading image…");
    const room = Math.max(40, Math.min(COLUMN, (this.width ?? COLUMN) - PAD * 2)), size = b.shown.size;
    if (!size) return image(b.shown.path).max_w(room);
    const scale = Math.min(1, room / size.w);
    return image(b.shown.path).w(Math.round(size.w * scale)).h(Math.round(size.h * scale)).flex_none().rounded(6);
  }

  preview(t) {
    const pane = v_flex().id("md-preview").flex_1().min_w(0).min_h(0)
      .on_size_change(({ width }, cx) => { if (width !== this.width) { this.width = width; cx.notify(); } });
    if (this.text.length > LONG) return pane.child(this.prose("md-long", this.text).scrollable(true).flex_1().min_h(0).p(PAD));
    return pane.child(v_flex().id("md-scroll").flex_1().min_h(0).overflow_y_scrollbar()
      .child(v_flex().w_full().max_w(COLUMN + PAD * 2).mx_auto().p(PAD).gap(12)
        .children(this.blocks.map((b, i) => b.src ? this.picture(t, b) : this.prose(`md-text-${i}`, b.text).w_full()))));
  }

  source() {
    return div().id("md-code").flex_1().min_w(0).min_h(0)
      .child(Editor.new(this.code).font_family(settings().font_family).text_size(13).size_full());
  }

  render(cx) {
    if (!checking()) this.follow(cx);
    const t = theme(), mode = viewMode();
    const root = v_flex().id("gm-md").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13);
    if (this.text === null || this.text === undefined) return root.child(div().p(PAD).text_color(t.dim).child(this.error ?? (this.doc ? "Loading…" : "No file")));
    if (mode === "preview") return root.child(this.preview(t));
    if (mode === "code") return root.child(this.source());
    // Side by side when the pane has the whole tab, else one above the other.
    const wide = Boolean(viewerOf(this.given.tab)?.zoomed);
    return root.child((wide ? h_flex().items_stretch() : v_flex()).size_full().min_h(0)
      .child(this.source())
      .child(div().flex_none().bg(t.border).when(wide, el => el.w(1).h_full()).when(!wide, el => el.h(1).w_full()))
      .child(this.preview(t)));
  }
}
