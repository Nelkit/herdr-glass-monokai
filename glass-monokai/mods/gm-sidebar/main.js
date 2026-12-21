// Modified from Herdr's shipped "sheet-side" mod (Apache-2.0). See NOTICE.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { agents, checking, keys, layout, openOverlay, props, run, settings, spaces, theme, updates, window } from "herdr";
import { AgentList } from "./agents.js";
import { overview } from "./overview.js";
import { SidebarMenu, formatShortcut, icon } from "./menus.js";
import { SpaceList } from "./spaces.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, sidebarMode, rememberWidth, toggleSidebar } from "./sidebar.js";

// As large as the design, or what the window leaves. `size`: the window's, in the px we write.
function openOverview(size) {
  openOverlay({ mod: "gm-agents", kind: "dialog", frame: "none",
    width: Math.min(1240, size.width - 48), height: Math.min(580, size.height - 48) });
}

export default class SheetSide extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      // Agents hang from their space as branches, so the same list draws both.
      this.agents = new AgentList(cx, persist);
      this.scroll = ScrollHandle.new();
    }
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, 15));
  }

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return h_flex().id("sheet-search").h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(svg("mods/workspace-chrome/search.svg").size(14).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  top(t, narrow, mac, width) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    const toggle = this.button(t, "sheet-sidebar-toggle", "sidebar", label,
      toggleSidebar);
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(toggle);
    }

    // The window buttons take the row's left side; then the Herdr logo, the search field and the fold button.
    return h_flex().size_full().pl(hasLights ? 76 : 10).pr(8).gap(8).items_center()
      .child(image("frame/welcome/herdr.png").size(22).rounded(5).flex_none())
      .child(this.search(t, mac, width - 60))
      .child(toggle);
  }

  heading(t, title) {
    return h_flex().h(30).flex_none().px(8).items_center().justify_between()
      .text_size(11.5).font_medium().text_color(t.dim).child(title);
  }

  footer(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    const openMachines = () => openOverlay({ mod: "gm-sidebar", kind: "popup", width: 220, height: 320,
      props: { menu: "machines" } });
    const { app, mode } = updates();
    const settings = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative().when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (narrow) return h_flex().size_full().items_center().justify_center()
      .child(this.button(t, "sheet-machines", machine ? "server" : "monitor", label, openMachines).w(22))
      .child(settings.w(22));

    const row = (id, glyph, text, action) => h_flex().id(id).h(30).px(8).gap(9).items_center().rounded(7)
      .text_size(13).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .on_click(action).child(icon(glyph, 15)).child(div().min_w(0).truncate().child(text));
    const dot = Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading)));
    return v_flex().size_full().p(8).gap(2)
      .child(row("sheet-settings-row", "settings", "Settings", () => run("app.settings"))
        .relative().when(dot, el => el.child(div().absolute().top(9).left(20).size(6).rounded_full().bg(t.accent))))
      .child(row("sheet-add-machine", "plus", "Add machine", () => run("mod.open", { name: "machine-add" })));
  }

  // Opens the overview; the badge counts the agents waiting for an answer.
  agentsButton(t, width) {
    const { waiting } = overview();
    // Measuring the window is only allowed while drawing, so the click uses this.
    const view = globalThis.window.viewport_size(), zoom = settings().zoom || 1;
    const size = { width: view.width / zoom, height: view.height / zoom };
    return h_flex().id("sheet-agents").h(26).flex_none().px(9).gap(7).items_center().rounded(7).border_1().border_color(t.border)
      .bg(t.hover).text_size(12).text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.selected)).tooltip("Agents overview")
      .on_click(() => openOverview(size))
      .child(svg("mods/gm-agents/board.svg").size(13).flex_none())
      .when(width >= 210, el => el.child("Agents"))
      .when(waiting > 0, el => el.child(h_flex().h(17).min_w(17).px(5).items_center().justify_center().rounded_full()
        .bg("#f926722e").text_color("#ff86af").text_size(10.5).font_semibold().child(String(waiting))));
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, mac, width) {
    // Same test as top(): without the window buttons, that block shows the expand button itself.
    const lights = mac && !window()?.fullscreen && window()?.titlebar === "none";
    const allSpaces = spaces();
    const spaceRows = this.spaces.rows(t, narrow, allSpaces, narrow ? undefined : this.agents.bySpace(t));
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    return v_flex().size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .child(this.heading(t, narrow ? "" : "Workspaces").mt(1).mx(narrow ? 0 : 8)
        // Room above and below the Agents button, as in the design.
        .when(!narrow, el => el.h(48).pt(4))
        // On macOS the window buttons fill the block above the rail, so the expand button sits here.
        .when(narrow, el => el.justify_center().px(0).gap(4)
          .when(lights, el => el.child(this.button(t, "sheet-sidebar-expand", "sidebar", "Expand sidebar", toggleSidebar))))
        .child(h_flex().gap(4).items_center().when(!narrow, el => el.child(this.agentsButton(t, width)))
          .child(this.button(t, "sheet-new-space", "plus", "New space", () => run("space.new")))))
      .child(v_flex().id("sheet-spaces").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .on_size_change((_size, cx) => {
          if (this.spaces.activeAt < 0) return;
          this.revealSpace();
          cx.notify();
        })
        .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
        .children(spaceRows));
  }

  render() {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return this.top(t, narrow, window()?.platform === "macos", width);
      case "foot": return this.footer(t, narrow);
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
