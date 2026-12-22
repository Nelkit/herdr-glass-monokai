// Modified from Herdr's shipped "sheet-side" mod (Apache-2.0). See NOTICE.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { agents, checking, keys, layout, openOverlay, props, run, settings, spaces, theme, updates, window } from "herdr";
import { AgentList } from "./agents.js";
import { overview } from "./overview.js";
import { SidebarMenu, formatShortcut, icon } from "./menus.js";
import { SpaceList } from "./spaces.js";
import { ORDERS, orderMode } from "./recent.js";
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
    return h_flex().id("sheet-search").h(32).flex_1().min_w(0).items_center().px(9).gap(8).rounded(9)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(svg("mods/workspace-chrome/search.svg").size(14).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  // Folds or unfolds the sidebar: beside the workspaces' buttons, and on the rail in the top block.
  foldButton(t, narrow) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    return this.button(t, "sheet-sidebar-toggle", "sidebar", label, toggleSidebar);
  }

  top(t, narrow, mac, width) {
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(this.foldButton(t, narrow));
    }

    // The window buttons take the row's left side; then the Herdr logo and the search field.
    return h_flex().size_full().pl(hasLights ? 76 : 10).pr(6).gap(8).items_center()
      .child(image("frame/welcome/herdr.png").size(28).rounded(7).flex_none())
      .child(this.search(t, mac, width - 26));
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
    const rail = !expanded(width);
    return h_flex().id("sheet-agents").h(26).flex_none().relative().px(rail ? 3 : 9).gap(rail ? 3 : 7).items_center().rounded(7).border_1().border_color(t.border)
      .bg(t.hover).text_size(rail ? 11 : 12).text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.selected)).tooltip("Agents overview")
      .on_click(() => openOverview(size))
      .child(svg("mods/gm-sidebar/bot.svg").size(rail ? 13 : 15).flex_none())
      .when(rail || width >= 210, el => el.child("Agents"))
      // On the rail the count sits on the corner, as there is no room beside the name.
      .when(waiting > 0, el => el.child(h_flex().h(17).min_w(17).px(5).items_center().justify_center().rounded_full()
        .when(rail, badge => badge.absolute().top(-7).right(-6).h(14).min_w(14).px(3))
        .bg(rail ? t.blocked : "#f926722e").text_color(rail ? "#17181a" : "#ff86af").text_size(rail ? 9.5 : 10.5).font_semibold().child(String(waiting))));
  }

  orderButton(t) {
    const label = ORDERS.find(([mode]) => mode === orderMode())[1];
    return h_flex().id("sheet-space-order").size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(`Order: ${label}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOverlay({ mod: "gm-sidebar", kind: "popup", width: 180, height: 103, props: { menu: "order" } }))
      .child(svg("mods/gm-sidebar/sort.svg").size(15).flex_none());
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
    const spaceRows = this.spaces.rows(t, narrow, allSpaces, this.agents.bySpace(t));
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    const newSpace = this.button(t, "sheet-new-space", "plus", "New space", () => run("space.new"));
    return v_flex().size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      // On the rail: the same two buttons in the same order, and Agents under them.
      .child(narrow
        ? v_flex().flex_none().mt(1).pb(14).gap(4).items_center()
          .child(h_flex().h(30).gap(4).items_center().child(newSpace)
            .when(lights, el => el.child(this.foldButton(t, narrow))))
          .child(this.agentsButton(t, width))
        // Room above and below the Agents button, as in the design.
        : this.heading(t, h_flex().gap(4).items_center().child("Workspaces").child(newSpace)).mt(1).mx(8).h(48).pt(4)
          .child(h_flex().gap(4).items_center().child(this.agentsButton(t, width)).child(this.orderButton(t))
            .child(this.foldButton(t, narrow))))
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
