// Overview dialog: every agent on a board by state, or the terminals that aren't agents.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, home, panes, props, run, shared, spaces, terminals, theme, window } from "herdr";
import { age, appIcon, clean, colorFill, labelsFor, overview } from "./overview.js";

const COLUMNS = [["blocked", "Needs you"], ["working", "Working"], ["done", "Done"], ["idle", "Idle"]];
const SHOWN = 4; // Active sub-agents named on a card.

function folder(cwd) {
  const h = home();
  return !cwd ? "" : cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

// Live terminals whose program isn't an agent (nor one of its helpers), in space and tab order.
function plainTerminals(sp, helpers) {
  const spaceOf = new Map(), tabOf = new Map();
  for (const s of sp) for (const tab of s.tabs) { spaceOf.set(tab.id, s); tabOf.set(tab.id, tab); }
  const order = new Map([...tabOf.keys()].map((id, i) => [id, i]));
  const all = panes().filter(p => p.terminal), placed = new Set(all.map(p => p.terminal));
  const shown = all.filter(p => !p.status && !helpers.has(p.terminal))
    .sort((a, b) => (order.get(a.tab) ?? 1e9) - (order.get(b.tab) ?? 1e9))
    .map(p => {
      const title = clean(p.title), tab = tabOf.get(p.tab), program = p.program?.name ?? "Terminal";
      const telling = title && !/^[^\p{L}\p{N}]*[~/…]|^[A-Za-z]:\\/u.test(p.title) && title !== p.terminal && !/^t\d+$/.test(title) && !title.includes("@") && title.toLowerCase() !== program.toLowerCase();
      return { address: p.terminal, program: p.program, space: spaceOf.get(p.tab), cwd: p.cwd,
        label: p.name || (tab?.named ? tab.name : program), detail: telling ? title : program, open: () => run("pane.focus", { pane: p.pane }) };
    });
  // Running without a pane (parked): shown over the tab instead.
  const parked = terminals().filter(k => k.state === "live" && !k.status && !k.parent && !placed.has(k.address) && !helpers.has(k.address))
    .map(k => ({ address: k.address, program: k.program, space: null, cwd: k.cwd ?? null, label: k.name || k.program?.name || k.address,
      detail: "No pane", open: () => run("terminal.peek", { terminal: k.address }) }));
  return [...shown, ...parked];
}

export default class Overview extends View {
  init(_props, cx) {
    this.view = "agents";
    if (!checking()) cx.timer.every(30000, cx => { if (window()?.visible) cx.notify(); }); // Ages.
  }

  close() { const id = props()?.overlay; if (id) closeOverlay(id); }

  tab(t, id, label, count) {
    const on = this.view === id;
    return h_flex().id(`overview-${id}`).h(26).px(10).gap(5).items_center().rounded(6).cursor_pointer().text_size(12.5)
      .text_color(on ? t.foreground : t.muted).when(on, el => el.bg(t.selected)).hover(s => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.view = id; cx.notify(); }).child(label).child(String(count));
  }

  card(t, item, title, colors, now) {
    const { agent: a, helpers, status } = item, hue = colorFill(colors[a.space]), waiting = status === "blocked";
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null, pic = appIcon(a.program, 18, t);
    // Those at work now, by name; a long list is cut short.
    const active = helpers.map(k => ({ ...k, status: agents().find(x => x.address === k.address)?.status ?? k.status }))
      .filter(k => ["working", "blocked", "error"].includes(k.status));
    return v_flex().id(`card-${a.address}`).flex_none().px(12).py(11).gap(9).rounded(9).border_1()
      .border_color(waiting ? t.blocked + "99" : t.border).bg("#ffffff0a").hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => { this.close(); run("agent.focus", { terminal: a.address }); })
      .child(h_flex().gap(9).items_center().when(Boolean(pic), el => el.child(pic))
        .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_medium().child(title)))
      .child(h_flex().gap(7).items_center().text_size(12).text_color(t.dim)
        .child(svg("mods/workspace-chrome/folder.svg").size(14).flex_none().text_color(hue))
        .child(div().flex_1().min_w(0).truncate().text_color(hue).child(machine ? `${a.space_name} · ${machine}` : a.space_name))
        .when(a.since != null, el => el.child(div().flex_none().child(age(now - a.since)))))
      .when(helpers.length > 0, el => el.child(div().text_size(12).text_color(t.dim)
        .child(`${helpers.length} subagent${helpers.length === 1 ? "" : "s"}`)))
      .when(active.length > 0, el => el.child(v_flex().gap(4)
        .children(active.slice(0, SHOWN).map(k => h_flex().gap(7).items_center().pl(4).text_size(12).text_color(t.muted)
          .child(h_flex().w(12).flex_none().justify_center().child(k.status === "working"
            ? svg("mods/workspace-chrome/spinner.svg").size(11).text_color(t.working).spin(900)
            : div().size(7).rounded_full().bg(t.blocked)))
          .child(div().flex_1().min_w(0).truncate().child(k.name || k.template || k.program?.name || k.address))))
        .when(active.length > SHOWN, list => list.child(div().pl(23).text_size(11.5).text_color(t.dim).child(`+${active.length - SHOWN} more`)))));
  }

  board(t, list) {
    const titles = labelsFor(list.map(i => i.agent)), colors = shared("space.colors") ?? {}, now = Date.now();
    return h_flex().flex_1().min_h(0).items_stretch().p(14).gap(12).children(COLUMNS.map(([status, label]) => {
      const items = list.filter(i => i.status === status)
        .sort((a, b) => (b.agent.since ?? 0) - (a.agent.since ?? 0)), hue = t[status] ?? t.dim;
      return v_flex().id(`column-${status}`).flex_1().min_w(0).min_h(0).rounded(10).border_1().border_color(t.border).bg("#ffffff05").overflow_hidden()
        .child(h_flex().h(44).flex_none().px(14).gap(9).items_center().border_b(2).border_color(hue)
          .child(div().size(8).flex_none().rounded_full().bg(hue))
          .child(div().text_size(13.5).font_medium().child(label))
          .child(div().text_size(13.5).text_color(t.dim).child(String(items.length))))
        .child(v_flex().id(`cards-${status}`).flex_1().min_h(0).p(10).gap(8).overflow_y_scrollbar()
          .children(items.map(i => {
            const { label, detail, task } = titles.get(i.agent.address);
            return this.card(t, i, task ?? detail ?? (i.agent.program?.name || label), colors, now);
          })));
    }));
  }

  list(t, rows) {
    const colors = shared("space.colors") ?? {};
    if (!rows.length) return div().flex_1().p(24).text_size(13).text_color(t.dim).child("No terminals");
    return v_flex().id("overview-terminals").flex_1().min_h(0).p(14).gap(2).overflow_y_scrollbar().children(rows.map(r => {
      const pic = appIcon(r.program, 17, t), hue = r.space ? colorFill(colors[r.space.id]) : t.dim;
      return h_flex().id(`terminal-${r.address}`).h(36).flex_none().px(12).gap(10).items_center().rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click(() => { this.close(); r.open(); })
        .child(h_flex().w(18).flex_none().justify_center().when(Boolean(pic), el => el.child(pic)))
        .child(div().w(200).flex_none().truncate().text_size(13).child(r.label))
        .child(h_flex().w(230).flex_none().gap(7).items_center().text_size(12.5).text_color(hue)
          .child(svg("mods/workspace-chrome/folder.svg").size(14).flex_none())
          .child(div().min_w(0).truncate().child(r.space?.name ?? "—")))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(r.detail))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim).child(folder(r.cwd)));
    }));
  }

  render() {
    const t = theme(), sp = spaces(), { list, nested } = overview(), rows = plainTerminals(sp, nested);
    const machines = new Set(sp.map(s => s.machine)), only = machines.size === 1 ? [...machines][0] : null;
    return v_flex().size_full().min_h(0).rounded(12).border_1().border_color("#ffffff2e").bg(t.popover).overflow_hidden()
      .text_color(t.foreground).text_size(13)
      .child(h_flex().h(56).flex_none().pl(20).pr(14).gap(14).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(16.5).font_semibold().child("Overview"))
        .child(h_flex().p(2).gap(2).rounded(8).border_1().border_color(t.border)
          .child(this.tab(t, "agents", "Agents", list.length)).child(this.tab(t, "terminals", "Terminals", rows.length)))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(machines.size > 1 ? `${machines.size} machines` : only ?? "This computer"))
        .child(h_flex().id("overview-close").size(28).flex_none().items_center().justify_center().rounded(7).text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Close").on_click(() => this.close())
          .child(svg("mods/workspace-chrome/x.svg").size(15))))
      .child(this.view === "agents" ? this.board(t, list) : this.list(t, rows));
  }
}
