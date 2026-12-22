// Modified from Herdr's shipped "sheet-side" mod (Apache-2.0). See NOTICE.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, hc, run, shared, setAgentOrder, window, layoutOptions } from "herdr";
import { age, appIcon, inside, labelsFor } from "./overview.js";

const rank = { blocked: 4, done: 3, working: 2, idle: 1 };
const urgency = status => rank[status] ?? 0;
const sections = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
export const groupedBySpace = () => shared("agents.sort") === "grouped";

function mark(t, status, compact = false) {
  if (status === "blocked") return h_flex().h(18).px(compact ? 4 : 6).flex_none().items_center().justify_center().rounded(5)
    .bg("#f926722e").text_color("#ff86af").text_size(10.5).font_semibold().child(compact ? "!" : "Needs you");
  const slot = h_flex().w(16).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(svg("mods/workspace-chrome/spinner.svg").size(13).text_color(t.working).spin(900));
  const dot = div().size(8).rounded_full();
  if (status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
  return status === "done" ? slot.child(dot.bg(t.done)) : slot;
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose. Read fresh
// each time: several copies of this mod share the store, and none may write over another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = choices => localStorage.setItem("helpers.folded", JSON.stringify(choices));

export class AgentList {
  constructor(cx, persist) {
    this.persist = persist;
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.folded = new Set();
    this.pendingPins = new Map();
    this.writingPins = new Set();
    this.restoringPins = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("agents.changed") ?? "{}"); }
    catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};

    if (persist) cx.timer.every(30000, cx => { if (window()?.visible && agents().length) cx.notify(); });
  }

  restorePins(all) {
    const stored = localStorage.getItem("agents.pendingPins");
    if (!stored) return;
    let pins;
    try { pins = JSON.parse(stored); } catch { return; }
    if (!Array.isArray(pins) || !pins.length) return;

    const live = new Map(all.filter(terminal => terminal.state === "live").map(terminal => [terminal.address, terminal]));
    // The core's label is the confirmation, even if the write was sent earlier.
    const pending = pins.filter(address => {
      if (typeof address !== "string" || !address) return false;
      const terminal = live.get(address);
      if (!terminal || terminal.labels?.["herdr.pinned"]) {
        this.restoringPins.delete(address);
        return !terminal;
      }
      if (!this.restoringPins.has(address)) {
        this.restoringPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length !== pins.length) localStorage.setItem("agents.pendingPins", JSON.stringify(pending));
  }

  togglePin(agent, cx) {
    const request = this.pendingPins.get(agent.address);
    this.writePin(agent.address, !(request?.visible ? request.pinned : agent.pinned), cx);
  }

  writePin(address, pinned, cx) {
    const request = { pinned, accepted: false, visible: true };
    this.pendingPins.set(address, request);
    this.hovered = null;
    cx.notify();
    // The feedback can expire while an older request still holds up this one.
    cx.timer.after(4000, cx => {
      if (this.pendingPins.get(address) !== request) return;
      request.visible = false;
      if (request.accepted) this.pendingPins.delete(address);
      cx.notify();
    });

    // Use the same core label as terminal.pin, with a result we can check.
    // Serialize clicks on one row so a slow pin cannot overwrite a newer unpin.
    if (this.writingPins.has(address)) return;
    this.writingPins.add(address);
    cx.spawn(async cx => {
      try {
        for (let next = this.pendingPins.get(address); next; next = this.pendingPins.get(address)) {
          let accepted = false;
          try {
            const result = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
            accepted = result.code === 0;
          } catch {}
          if (this.pendingPins.get(address) !== next) continue;
          if (accepted && next.visible) next.accepted = true;
          else this.pendingPins.delete(address);
          cx.notify();
          break;
        }
      } finally {
        this.writingPins.delete(address);
      }
    });
  }

  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const status = a.status === "done" ? "idle" : a.status;
      const previous = this.changed[a.address];
      if ((previous?.s ?? previous?.status) === status) continue;
      this.changed[a.address] = { s: status, at: now };
      dirty = true;
    }
    if (!dirty) return;
    const addresses = new Set(list.map(a => a.address));
    for (const [address, entry] of Object.entries(this.changed)) {
      if (!addresses.has(address) && now - entry.at > 30 * 86400000) {
        delete this.changed[address];
      }
    }
    // A fold outlives its agent only as long as the agent's age record does.
    if (this.persist) {
      const choices = helperChoices();
      const stale = Object.keys(choices).filter(a => !addresses.has(a) && !(a in this.changed));
      if (stale.length) { for (const a of stale) delete choices[a]; saveHelperChoices(choices); }
    }
    if (this.persist) localStorage.setItem("agents.changed", JSON.stringify(this.changed));
  }


  // Branch gutter, one 14px cell per depth: "│" passes by, "├" passes by and joins the row,
  // "└" joins and ends, "" is empty. `mid` is the row's middle, where the branch meets it.
  gutter(t, lines, mid) {
    return h_flex().h_full().flex_none().children(lines.map(kind => {
      let cell = div().relative().w(14).h_full().flex_none();
      if (kind === "│" || kind === "├") cell = cell.child(div().absolute().left(0).top(0).bottom(0).w(1.5).bg(t.input));
      if (kind === "└") cell = cell.child(div().absolute().left(0).top(0).h(mid).w(1.5).bg(t.input));
      if (kind === "├" || kind === "└") cell = cell.child(div().absolute().left(0).top(mid).w(10).h(1.5).bg(t.input));
      return cell;
    }));
  }

  // An agent hanging from its space: gutter, program icon, title, age and status.
  branch(t, a, { label, detail }, members, now, lines, folded, forced) {
    const toggle = (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const pic = appIcon(a.program, 21, t);
    const title = detail ?? (/^\d+$/.test(label) ? a.program?.name || label : label);
    const helperStatus = members.reduce((top, kid) => urgency(kid.status) > urgency(top) ? kid.status : top, null);
    return h_flex().id(`agent-${a.address}`).h(37).px(8).gap(9).rounded(7).flex_none().items_center()
      .when(a.focused, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .tooltip([a.space_name, detail, machine].filter(Boolean).join(" · "))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(this.gutter(t, lines, 14))
      .when(Boolean(pic), el => el.child(div().id(`agent-icon-${a.address}`).flex_none().child(pic)
        .when(members.length > 0 && !forced, icon => icon.on_click(toggle))))
      .child(div().flex_1().min_w(0).truncate().text_size(13)
        .text_color(a.status === "idle" && !a.focused ? t.muted : t.foreground).child(title))
      .when(Boolean(machine), el => el.child(div().text_size(10).text_color(t.dim).child(machine)))
      .when(members.length > 0, el => el.child(h_flex().id(`helper-fold-${a.address}`).gap(2).flex_none().items_center()
        .text_size(11.5).text_color(folded ? t[helperStatus] ?? t.dim : t.dim)
        .when(!forced, btn => btn.h(18).px(3).rounded(4).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(toggle).tooltip(folded ? "Show helpers" : "Hide helpers"))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11))
        .when(folded, btn => btn.child(String(members.length)))))
      .child(div().flex_none().text_size(12).text_color(t.dim).child(age(now - (a.since ?? this.changed[a.address].at))))
      .child(mark(t, a.status));
  }

  // A helper (sub-agent) one level below its agent.
  helper(t, { terminal: k, status, lines }, shown, listed) {
    const pic = appIcon(k.program, 17, t);
    return h_flex().id(`helper-${k.address}`).h(31).pl(18).pr(8).gap(7).rounded(7).flex_none().items_center()
      .when(k.address === shown, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      // A sub-agent without a terminal leads to its agent's.
      .on_click(() => run(listed.has(k.owner ?? k.address) ? "pane.focus" : "terminal.peek", { terminal: k.owner ?? k.address }))
      .child(this.gutter(t, lines, 15))
      .when(Boolean(pic), el => el.child(div().flex_none().child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(k.address === shown ? t.foreground : t.muted)
        .child(k.name || k.template || k.program?.name || k.address))
      .child(mark(t, status, true));
  }

  // Every agent as branch rows, keyed by space id: { rows, order, count, state }.
  // `state` is the most urgent status in the space (helpers included).
  bySpace(t) {
    const all = terminals();
    const list = agents();
    const listed = new Map(list.map(a => [a.address, a.status]));
    const families = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!families.has(k.parent)) families.set(k.parent, []);
      families.get(k.parent).push(k);
    }
    const byAddress = new Map(all.map(k => [k.address, k]));
    const tree = (parent, lead = []) => {
      const owner = byAddress.get(parent);
      const unseen = inside(owner).map(k => ({ ...k, program: owner.program }));
      const members = [...(families.get(parent) ?? []), ...unseen];
      return members.flatMap((k, i) => {
        const last = i === members.length - 1;
        const status = listed.get(k.address) ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status);
        return [{ terminal: k, status, lines: [...lead, last ? "└" : "├"] }, ...tree(k.address, [...lead, last ? "" : "│"])];
      });
    };
    const descendants = parent => (families.get(parent) ?? []).flatMap(k => [k.address, ...descendants(k.address)]);
    const nested = new Set(list.flatMap(a => descendants(a.address)));
    const now = Date.now();
    this.track(list, now);
    const top = list.filter(a => !nested.has(a.address));
    const titles = labelsFor(top);
    const shown = focused()?.agent;
    const choices = helperChoices();
    const grouped = new Map();
    for (const a of top) {
      if (!grouped.has(a.space)) grouped.set(a.space, []);
      grouped.get(a.space).push(a);
    }
    const result = new Map();
    for (const [space, members] of grouped) {
      const rows = [];
      const order = [];
      let state = null;
      members.forEach((a, i) => {
        const last = i === members.length - 1;
        const kids = tree(a.address, []);
        const forced = kids.some(k => k.status === "blocked");
        // Until the person chooses, the layout's option decides; a helper that needs you always shows.
        const folded = (choices[a.address] ?? layoutOptions().helpers === "folded") && !forced;
        rows.push(this.branch(t, a, titles.get(a.address), kids, now, [], folded, forced));
        order.push(a.address);
        if (!folded) for (const k of kids) rows.push(this.helper(t, k, shown, listed));
        for (const status of [a.status, ...kids.map(k => k.status === "done" ? "idle" : k.status)]) {
          if (urgency(status) > urgency(state)) state = status;
        }
      });
      result.set(space, { rows, order, count: members.length, state });
    }
    return result;
  }
}

export const statusMark = mark;
