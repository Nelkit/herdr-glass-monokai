// Modified from Herdr's shipped "sheet-tabs" mod (Apache-2.0). See NOTICE.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { Button, h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, checking, run, openOverlay, closeOverlay, props, theme, window, shared, setShared, layout, settings, nextCommand, exec, notify, readTextFile } from "herdr";
import { openDoc } from "./open.js";
import { activeProject, drain, readProject } from "./launch.js";
import { renderServices, runControl } from "./launch-ui.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";


// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const TAB_HEIGHT = 32;
const CRAMPED = 200; // room for tabs below this: both arrows would leave none for a tab
const COUNTER_ROOM = 50; // the single hidden-tabs counter and its margins
const PANELS = {
  files: { label: "Files", icon: "mods/files/file.svg" },
  changes: { label: "Changes", icon: "mods/changes/changes.svg" },
  usage: { label: "Usage", icon: "mods/gm-tabs/usage.svg" },
};

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

// Black or white text, whichever reads better on a program's background.
function inkOn(hex) {
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

function mix(background, foreground, weight) {
  return "#" + [1, 3, 5].map(i => {
    const base = parseInt(background.slice(i, i + 2), 16);
    const ink = parseInt(foreground.slice(i, i + 2), 16);
    return Math.round(base + (ink - base) * weight).toString(16).padStart(2, "0");
  }).join("");
}

function shownPanel(panel, body) {
  return panel && !panel.hidden ? body?.active ?? null : null;
}

function savedPanels() {
  try {
    const panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    if (panels && typeof panels === "object" && !Array.isArray(panels)) return panels;
  } catch {}
  return {};
}

// Close a tab only after a confirm dialog (the shipped "confirm" mod: Enter confirms, Esc cancels).
// Closing the last tab closes its space too: say so, and pass confirmed so Herdr does not ask twice.
function confirmCloseTab(id) {
  const space = spaces().find(sp => sp.tabs.some(tab => tab.id === id));
  const tab = space?.tabs.find(t => t.id === id);
  if (!tab) return;
  const last = space.tabs.length === 1;
  openOverlay({
    mod: "confirm", kind: "dialog", width: 380, height: 160,
    props: {
      title: `Close tab "${tab.name}"?`,
      detail: last ? `It is the last tab of "${space.name}": the space closes too, and its terminals end.`
                   : "Its terminals end.",
      command: { name: "tab.close", args: { id, confirmed: true } },
    },
  });
}

// The Agents board, sized as the sidebar's Agents button opens it.
function openAgentsBoard({ width, height }) {
  openOverlay({ mod: "gm-agents", kind: "dialog", frame: "none",
    width: Math.min(1240, width - 48), height: Math.min(580, height - 48) });
}

// The project's README in the Markdown viewer, beside the active tab's terminal.
async function openReadme() {
  const project = activeProject(), tab = spaces().find(s => s.active)?.tabs.find(t => t.active);
  if (!project || !tab) return notify({ title: "No project folder", body: "This space has no folder.", level: "warning" });
  const file = `${project.root}/README.md`;
  const found = await readTextFile(file, { on: project.on }).then(() => true, () => false);
  if (!found) return notify({ title: "No README.md", body: project.root, level: "warning" });
  const inTab = panes().filter(p => p.tab === tab.id && p.mod !== "gm-md");
  openDoc({ tab: tab.id, pane: (inTab.find(p => p.focused) ?? inTab[0])?.pane, file, on: project.on, cwd: project.root });
}

// Shows the active space's folder in the system's file manager.
async function revealProject() {
  const project = activeProject();
  if (!project) return notify({ title: "No project folder", body: "This space has no folder.", level: "warning" });
  if (project.on) return notify({ title: "Project is on another machine", body: `${project.on}: ${project.root}`, level: "warning" });
  const platform = window()?.platform;
  const opener = platform === "windows" ? "explorer" : platform === "macos" ? "open" : "xdg-open";
  const result = await exec(opener, [project.root]).catch(error => ({ code: 1, stderr: String(error) }));
  // explorer exits with 1 even when it opens the folder.
  if (result.code !== 0 && opener !== "explorer") notify({ title: "Could not open the folder", body: result.stderr || project.root, level: "error" });
}

export default class Tabs extends View {
  init(_props, cx) {
    // Opened as the popup listing tabs scrolled out of view.
    if (props()?.hidden) {
      this.menu = { ids: props().hidden, at: 0, focus: cx.focus_handle(), scroll: ScrollHandle.new() };
      this.menu.focus.focus();
      return;
    }
    // Opened as the popup listing the project's services.
    if (props()?.launch) {
      this.services = { project: props().launch };
      this.loadLaunch(cx);
      return;
    }
    // part "tabs": the tab strip; part "panels": the Files / Changes / Usage buttons in their own box.
    this.part = props()?.part ?? "tabs";
    // Commands: "close_tab" (keys.json) confirms first; the rest come from the command palette (mod.json).
    if (this.part !== "panels") cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        if (command === "reveal_project") await revealProject();
        if (command === "open_readme") await openReadme();
        if (command.startsWith("toggle_")) this.togglePanel(command.slice("toggle_".length), cx);
        if (command === "show_agents" && this.viewport) openAgentsBoard(this.viewport);
        if (command !== "close_tab") continue;
        const tab = spaces().find(sp => sp.active)?.tabs.find(t => t.active);
        if (tab) confirmCloseTab(tab.id);
      }
    });
    // The run control: the active project's launch file, looked at again now and then.
    if (this.part !== "panels" && !checking()) {
      this.launcher = {};
      this.loadLaunch(cx);
      cx.timer.every(3000, cx => { if (window()?.visible !== false) this.loadLaunch(cx); });
      cx.timer.every(500, cx => {
        // Another project: load its control here, since render may not call cx.notify().
        if (JSON.stringify(activeProject()) !== this.launchAt) this.loadLaunch(cx);
        drain(this.launcher);
      });
    }
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.shown = [];
    this.widths = new Map();
    this.edges = { left: [], right: [] };
  }

  loadLaunch(cx) {
    const project = this.services?.project ?? activeProject(), at = JSON.stringify(project);
    if (!project) { if (this.launch) { this.launch = null; cx.notify(); } return; }
    // Another project: drop the old control at once.
    if (at !== this.launchAt) { this.launchAt = at; this.launch = null; cx.notify(); }
    cx.spawn(async cx => {
      const found = await readProject(project);
      if (at !== this.launchAt) return;
      const next = found && { ...found, project };
      if (JSON.stringify(next) === JSON.stringify(this.launch)) return;
      this.launch = next;
      cx.notify();
    });
  }

  // The scroll position only settles after layout: look once things have moved.
  measure(cx) {
    if (!this.shown.length || this.measuring) return;
    this.measuring = cx.timer.after(30, cx => {
      this.measuring = null;
      // Size observers schedule a fresh measurement when the strip gets space.
      const next = this.hidden(), key = e => `${e.left}|${e.right}`;
      if (key(next) !== key(this.edges)) { this.edges = next; cx.notify(); }
    });
  }

  // Tabs at least partly scrolled out of view on each side, nearest first.
  hidden() {
    const off = this.scroll.offset().x, view = this.scroll.viewport_size().width;
    const left = [], right = [];
    // No room at all says nothing about what is hidden: emptying the list here would
    // remove the counter, give the strip room, bring the counter back, and so on.
    if (view <= 0) return this.edges;
    let x = 0;
    for (const { id } of this.shown) {
      const w = this.widths.get(id);
      if (w === undefined) return this.edges;
      if (x < off - 1) left.unshift(id);
      else if (x + w > off + view + 1) right.push(id);
      x += w;
    }
    return { left, right };
  }

  savePanel(space, value) {
    const panels = savedPanels();
    if (checking() || panels[space] === value) return;
    localStorage.setItem("panels", JSON.stringify({ ...panels, [space]: value }));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, cx => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  // As a press on that panel's button: opens it, or closes it when it's the one shown.
  togglePanel(id, cx) {
    const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    if (!panel || !PANELS[id]) return;
    this.choosePanel(spaces().find(s => s.active), shownPanel(panel, body) === id ? null : id, cx);
  }

  syncSidebar(sidebar) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    if (!sidebar) return;

    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the tab row's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = savedPanels()[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      if (switching && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.savePanel(space.id, now);
    }
  }

  renderMenu(t) {
    const close = () => closeOverlay(props().overlay);
    const allPanes = panes();
    const tabs = (spaces().find(s => s.active)?.tabs ?? []).filter(tab => this.menu.ids.includes(tab.id));
    const pick = tab => { close(); run("tab.select", { id: tab.id }); };
    return v_flex().id("hidden-tabs").track_focus(this.menu.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(tabs.length > 9, el => el.h(300).overflow_y_scrollbar().mode("hover").track_scroll(this.menu.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") close();
        else if ((e.key === "up" || e.key === "down") && tabs.length) {
          this.menu.at = (this.menu.at + (e.key === "down" ? 1 : tabs.length - 1)) % tabs.length;
          if (tabs.length > 9) this.menu.scroll.scroll_to_item(this.menu.at);
        }
        else if (e.key === "enter") { if (tabs[this.menu.at]) pick(tabs[this.menu.at]); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(tabs.map((tab, i) => {
        const lead = allPanes.find(p => p.tab === tab.id && p.program?.agent) ?? allPanes.find(p => p.tab === tab.id);
        const program = lead?.program;
        return h_flex().id(`hidden-tab-${tab.id}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .text_color(t.foreground).when(i === this.menu.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click(() => pick(tab))
          .child(div().size(14).flex_none().when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14))))
          .child(div().flex_1().min_w(0).truncate().child(label(tab, lead)))
          .when(tab.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
          .when(tab.status === "blocked" || tab.status === "done", el => el.child(div().size(6).rounded(3).flex_none().bg(t[tab.status])));
      }));
  }

  renderPanels(t, space, cx) {
    const enabled = shared("workspace.panels") ?? ["files", "changes", "usage"];
    const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    const stop = (_e, cx) => cx.stop_propagation();
    // Only one is open at a time: pressing the open one closes the panel.
    // Same height and edge space (6) as the tabs; the box is wide enough to leave about 8 between buttons.
    return h_flex().size_full().px(6).items_center().justify_between()
      .children(enabled.filter(id => PANELS[id]).map(id => {
        const on = Boolean(panel && !panel.hidden && body?.active === id);
        return h_flex().id(`panel-${id}`).h(TAB_HEIGHT).px(10).gap(7).flex_none().items_center().rounded(9)
          .accessibility_label(PANELS[id].label).text_size(12.5).when(on, el => el.bg(t.selected))
          .text_color(on ? t.foreground : t.muted).hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
          .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx))
          .child(svg(PANELS[id].icon).size(14)).child(PANELS[id].label);
      }));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.renderMenu(t);
    if (this.services) return renderServices(this.services.project, this.launch, t);
    const space = spaces().find(p => p.active);
    if (this.part === "panels") return this.renderPanels(t, space, cx);
    // Only a render can ask for the window's size: kept for the "show_agents" command.
    const view = globalThis.window.viewport_size(), zoom = settings().zoom || 1;
    this.viewport = { width: view.width / zoom, height: view.height / zoom };
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    const allPanes = panes();
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    rememberWidth(root, sidebar);
    this.syncSidebar(sidebar);
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    // Where this box's inside starts: the window's padding, its border, and the sidebar with its gap.
    const boxLeft = (root?.padding ?? 0) + 1 + (sidebar && !sidebar.hidden ? (sidebar.size?.px ?? 0) + (root?.gap ?? 0) : 0);
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - boxLeft)
      : 0;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const enabled = []; // the panel buttons have their own box (part "panels")
    const windows = w?.platform === "windows";
    const rowWidth = (this.rowWidth ?? Infinity) / settings().zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(6, lightsPadding) - 12 - captions - restore - 28 < 90;
    // 6: the same space a tab has above and below it in the 46 px box.
    const left = Math.max(compact ? 4 : 6, lightsPadding);
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    // The run control keeps its place: the tabs scroll in what it leaves.
    // Never show one project's control under another while its own is still loading.
    const launch = JSON.stringify(activeProject()) === this.launchAt ? this.launch : null;
    // Too narrow for both arrows and a tab: one counter and a run control without its name.
    // Decided from the window and the full control's width, never from what this choice draws.
    const fullRunWidth = runControl(launch, t, TAB_HEIGHT) ? (this.fullRunWidth ?? 190) + 8 : 0;
    const cramped = rowWidth - Math.max(6, lightsPadding) - 6 - restore - captionWidth - 28 - fullRunWidth < CRAMPED;
    const control = runControl(launch, t, TAB_HEIGHT, cramped);
    const runWidth = control ? ((cramped ? this.smallRunWidth ?? 100 : this.fullRunWidth ?? 190)) + 8 : 0;
    // The run control sits as far from the edge as it does from the top and bottom (6 in the 46 px box).
    const right = compact ? 4 : control ? 6 : 12;
    const tabRoom = rowWidth - left - right - restore - captionWidth - 28 - runWidth;
    // Keep room for the active tab before giving any of it to the panels.
    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0);
    const iconWidths = enabled.filter(panel => panel === "files" || panel === "changes").length * 32;
    const panelLabels = tabRoom >= 110 + panelWidths;
    const panelIcons = panelLabels || tabRoom >= 110 + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths : panelIcons ? iconWidths : 0)
      - (cramped && shown.length > 1 ? COUNTER_ROOM : 0);
    const narrowTab = tabWidth < 145;

    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, label, action, round = false, size = round ? 22 : 28) => div().id(id).size(size).flex_none().flex().items_center().justify_center()
      .rounded(round ? size / 2 : 6).when(round, el => el.bg(t.raised)).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so it still reads as part of the sheet.
    const onSheet = allPanes.filter(p => p.tab === selected);
    // glass: the active tab always uses the hover color (the theme background is transparent here,
    // and a program's own background would clash with the translucent window).
    const sheetColor = null;
    const ACTIVE_BG = t.selected;
    const sheetInk = sheetColor && inkOn(sheetColor);
    const closeInk = sheetColor && mix(sheetColor, sheetInk, 0.78);
    const item = (c, i) => {
      const lead = allPanes.find(p => p.tab === c.id && p.program?.agent) ?? allPanes.find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      const programSheet = c.active && sheetColor;
      const ink = c.active ? sheetInk ?? t.foreground : t.muted;
      const squeeze = c.active && narrowTab;
      const tab = h_flex().id(`tab-${c.id}`).h(TAB_HEIGHT).px(squeeze ? 4 : 13).gap(squeeze ? 4 : 7).rounded(9).border_1().border_color(c.active ? t.border : "#00000000").items_center().flex_none().text_size(12.5)
        .when(c.active, el => el.bg(ACTIVE_BG).font_medium()
          .when(Number.isFinite(tabWidth), tab => tab.max_w(Math.max(0, tabWidth - (compact ? 0 : 18))).tooltip(name)))
        .when(!programSheet, el => el.hover(s => s.bg(t.hover)))
        .text_color(ink)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from && from !== c.id && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(div().flex_none().opacity(c.active ? 1 : 0.6)
          .child(program.tint ? svg(program.icon).size(14).text_color(ink) : image(program.icon).size(14))))
        .child(div().min_w(0).max_w(170).truncate().child(name))
        .when(!squeeze && Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))
        .when(!squeeze && c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(!squeeze && (c.status === "blocked" || c.status === "done"), el => el.child(div().size(8).rounded_full().flex_none().bg(t[c.status])))
        .when(!squeeze && c.status === "idle", el => el.child(div().size(8).rounded_full().flex_none().border(1.5).border_color(t.idle ?? t.dim)))
        .when(c.active && !squeeze, el => el.child(div().id(`close-${c.id}`).flex_none().text_color(closeInk ?? t.dim).hover(s => s.text_color(ink))
          .accessibility_label("Close tab").tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); confirmCloseTab(c.id); }).child(svg("mods/pane/close.svg").size(12))));
      return h_flex().id(`tab-slot-${c.id}`).relative().h(TAB_HEIGHT).items_start().flex_none()
        // The space between tabs is part of the slot, so measure() counts it too.
        .pr(compact ? 2 : 8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .on_size_change((size, cx) => {
          this.widths.set(c.id, size.width / settings().zoom);
          if (i <= active) { this.scroll.scroll_to_item(active); cx.notify(); }
          this.measure(cx);
        })
        .child(tab);
    };
    this.shown = shown;
    const ids = new Set(shown.map(tab => tab.id));
    for (const id of this.widths.keys()) if (!ids.has(id)) this.widths.delete(id);
    if (!shown.length) {
      this.measuring?.cancel();
      this.measuring = null;
      this.edges = { left: [], right: [] };
    }
    const shape = `${[...ids]}|${selected}|${this.rowWidth}|${runWidth}|${cramped}`;
    if (shape !== this.shape) { this.shape = shape; this.measure(cx); }
    const hiddenLeft = this.edges.left.filter(id => ids.has(id)), hiddenRight = this.edges.right.filter(id => ids.has(id));
    const hiddenAll = [...hiddenLeft, ...hiddenRight];
    // How many tabs are off that side ("all": both, when cramped); a click lists them.
    const more = (side, hidden) => div().h(TAB_HEIGHT).self_center().flex_none().flex().items_center().when(side === "left", el => el.mr(4)).when(side !== "left", el => el.ml(4).mr(6))
      .child(h_flex().id(`more-${side}`).h(22).px(7).items_center().rounded(11).text_size(11.5).font_medium()
        .bg(t.raised).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
        .accessibility_label(`${hidden.length} more tabs`).tooltip(`${hidden.length} more`)
        .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "gm-tabs", kind: "popup", width: 220,
          height: Math.min(310, hidden.length * 31 + 10), props: { hidden } }))
        .child(side === "left" ? `‹ ${hidden.length}` : side === "right" ? `${hidden.length} ›` : `${hidden.length} ▾`));
    const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
    const fade = side => div().absolute().top(0).h_full().w(36).when(side === "left", el => el.left(0)).when(side === "right", el => el.right(0))
      .child(globalThis.window.paint_path(rect, Background.linear_gradient(side === "left" ? 270 : 90, `${t.chrome}00`, t.chrome)).absolute().top(0).left(0).size_full());
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label));
    };
    const windowIcon = name => svg(`mods/tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const captionSize = compact ? 20 : windows ? 28 : 22;
    return h_flex().id("sheet-tab-row").relative().size_full().min_w(0).pl(left).pr(right)
      .on_size_change(({ width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move(e => { if (e.pressed_button !== "left") this.pressed = null; })
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel((e, cx) => { this.wheel(e); this.measure(cx); })
      .when(Boolean(sidebar?.hidden), el => el.child(h_flex().h(TAB_HEIGHT).self_center().flex_none().items_center()
        .child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(6)
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
          .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
          .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15)))))
      .when(!cramped && hiddenLeft.length > 0, el => el.child(more("left", hiddenLeft)))
      .child(div().relative().flex_initial().min_w(0).h_full()
        .child(h_flex().id("tab-scroll").h_full().items_center().overflow_x_scroll().track_scroll(this.scroll)
          .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } this.measure(cx); })
          .children(shown.map(item)))
        .when(!cramped && hiddenLeft.length > 0, el => el.child(fade("left")))
        .when(!cramped && hiddenRight.length > 0, el => el.child(fade("right"))))
      .when(!cramped && hiddenRight.length > 0, el => el.child(more("right", hiddenRight)))
      .when(cramped && hiddenAll.length > 0, el => el.child(more("all", hiddenAll)))
      .child(div().h(TAB_HEIGHT).self_center().flex_none().flex().items_center()
        .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(15), "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))))
      .child(div().flex_1())
      .when(Boolean(control), el => el.child(h_flex().h(TAB_HEIGHT).self_center().flex_none().items_center().ml(8)
        .on_size_change(({ width }, cx) => {
          const next = width / settings().zoom, key = cramped ? "smallRunWidth" : "fullRunWidth";
          if (next !== this[key]) { this[key] = next; cx.notify(); }
        })
        .child(control)))
      .child(h_flex().h(TAB_HEIGHT).self_center().flex_none().items_center()
        .when(w?.buttons, el => el.child(h_flex().ml(compact ? 0 : 16).gap(compact ? 4 : 8).flex_none()
          .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), !windows, captionSize))
          .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), !windows, captionSize))
          .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close"), !windows, captionSize)))));
  }
}
