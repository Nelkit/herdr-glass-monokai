// Usage panel: how much of each agent's rate limits is used and when they reset. Data comes from
// usage.sh (Claude Code: ~/.claude/usage.json, written by its statusline; Codex: its newest session
// logs). To add an agent, add a provider below.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, run, theme, window } from "herdr";

const POLL = 30000;
const WARN = 80; // From this % the bar turns orange.

const windowName = minutes => minutes === 10080 ? "week" : minutes % 1440 === 0 ? `${minutes / 1440}d` : minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`;

// One limit: { label, pct, reset (epoch seconds) }, or null when the agent didn't report it.
const claudeLimit = (label, w) => typeof w?.used_percentage === "number" ? { label, pct: w.used_percentage, reset: w.resets_at } : null;
const codexLimit = w => typeof w?.used_percent === "number" ? { label: windowName(w.window_minutes), pct: w.used_percent, reset: w.resets_at } : null;

// Each provider turns usage.sh's JSON into { plan, at (epoch seconds), limits }.
const PROVIDERS = [
  {
    name: "Claude", icon: "icons/claude.svg",
    read: ({ claude }) => ({ plan: null, at: claude?.updated_at ?? null, limits: [claudeLimit("5h", claude?.five_hour), claudeLimit("week", claude?.seven_day)].filter(Boolean) }),
  },
  {
    name: "Codex", icon: "icons/codex.svg",
    read: ({ codex }) => ({ plan: codex?.plan ?? null, at: codex?.at ? Date.parse(codex.at) / 1000 : null, limits: [codexLimit(codex?.primary), codexLimit(codex?.secondary)].filter(Boolean) }),
  },
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// 11:20 pm today, Mon 4:00 pm within a week, May 10 further away.
function when(seconds, now) {
  const d = new Date(seconds * 1000), today = new Date(now * 1000);
  if (Math.abs(seconds - now) > 7 * 86400) return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const time = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "am" : "pm"}`;
  return d.toDateString() === today.toDateString() ? time : `${DAYS[d.getDay()]} ${time}`;
}

function ago(seconds) {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}

export default class Usage extends View {
  init(_props, cx) {
    this.data = null;
    if (checking()) return;
    this.load(cx);
    cx.timer.every(POLL, cx => { if (window()?.visible) this.load(cx); });
  }

  load(cx) {
    cx.spawn(async cx => {
      try {
        const r = await exec("sh", [`${appHome()}/mods/gm-usage/usage.sh`], { timeout: 10000 });
        if (r.code !== 0) throw new Error(r.stderr);
        this.data = JSON.parse(r.stdout);
      } catch { this.data ??= {}; } // Keep the last good reading.
      cx.notify();
    });
  }

  limit(t, { label, pct, reset }, now) {
    // Once a limit has reset, the last figure no longer says anything: the agent hasn't reported since.
    const known = typeof reset === "number", over = known && reset <= now;
    const used = over ? 0 : Math.min(100, Math.max(0, pct)), hot = used >= WARN;
    return h_flex().items_start().gap(10).text_size(12.5)
      .child(div().w(38).flex_none().text_color(t.muted).child(label))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(h_flex().h(18).items_center()
          .child(h_flex().w_full().h(6).rounded(3).bg(t.selected).overflow_hidden()
            .when(used > 0, el => el.child(div().h_full().w(0).flex_grow(used).rounded(3).bg(hot ? "#fd971f" : t.ansi4)))
            .child(div().h_full().w(0).flex_grow(100 - used))))
        .when(known, el => el.child(div().text_size(12).text_color(t.dim).child(`${over ? "reset" : "resets"} ${when(reset, now)}`))))
      .child(div().min_w(36).flex_none().whitespace_nowrap().text_right().text_color(over ? t.dim : hot ? "#fd971f" : t.foreground).child(over ? "No data" : `${Math.round(pct)}%`));
  }

  card(t, { name, icon }, { plan, limits }, now) {
    return v_flex().flex_none().px(14).py(12).gap(8).rounded(10).border_1().border_color(t.border).bg("#ffffff0a")
      .child(h_flex().gap(9).items_center()
        .child(image(icon).size(18).flex_none())
        .child(div().text_size(13).font_semibold().child(name))
        .when(Boolean(plan), el => el.child(div().text_size(12).text_color(t.dim).child(plan))))
      .children(limits.map(l => this.limit(t, l, now)))
      .when(!limits.length, el => el.child(div().text_size(12).text_color(t.dim).child("No data")));
  }

  render() {
    const t = theme(), now = Math.floor(Date.now() / 1000);
    const read = this.data ? PROVIDERS.map(p => [p, p.read(this.data)]) : [];
    const latest = Math.max(0, ...read.map(([, info]) => info.at ?? 0));
    return v_flex().id("usage").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      // Same header as Files and Changes.
      .child(h_flex().h(42).flex_none().pl(16).pr(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_none().font_semibold().child("Usage"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(latest ? ago(now - latest) : ""))
        .child(h_flex().id("panel-close").size(26).flex_none().items_center().justify_center().rounded(7).cursor_pointer()
          .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Close panel")
          .on_click(() => run("layout.hide", { id: "panel" })).child(svg("mods/workspace-chrome/x.svg").size(14))))
      .child(v_flex().id("usage-cards").flex_1().min_h(0).overflow_y_scrollbar().p(10).gap(10)
        .when(!this.data, el => el.child(div().p(6).text_size(12).text_color(t.dim).child("Reading usage…")))
        .children(read.map(([p, info]) => this.card(t, p, info, now))));
  }
}
