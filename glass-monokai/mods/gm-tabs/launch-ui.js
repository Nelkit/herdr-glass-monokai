// The run control in the tab bar, as a split button [icon name ⌄ | ▶], and its dropdown.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, layout, openOverlay, props, setShared, shared } from "herdr";
import { isRunning, keyOf, queued, start, stop } from "./launch.js";

const SELECTED = "gm-launch.selected";
const PLAY = "#8EC174", STOP = "#F62634";
// Herdr's own program icons, by the first tool a command names, with each tool's color.
const TOOLS = {
  npm: "#e0484d", pnpm: "#f69220", yarn: "#4aa3d0", bun: "#f3dcae", node: "#7ac96b", deno: "#ececec",
  vite: "#b491ff", next: "#ececec", python: "#5a9fd4", uv: "#de5fe9", fastapi: "#2ec4a6", flask: "#ececec",
  go: "#66d9ef", cargo: "#fd971f", docker: "#4aa3f0", make: "#e6db74", ruby: "#e0484d", php: "#9a9de0",
  dotnet: "#9a7cff", flutter: "#66d9ef", gradle: "#7ac96b", java: "#fd971f",
};

function toolOf(command = "") {
  for (const word of command.split(/[\s;&|'"()=]+/)) {
    const name = word.split("/").pop().replace(/^python\d.*/, "python");
    if (Object.hasOwn(TOOLS, name)) return name;
  }
  return "shell";
}

const toolIcon = (t, config) => {
  const tool = toolOf(config?.command);
  return svg(`icons/${tool}.svg`).size(14).flex_none().text_color(TOOLS[tool] ?? t.muted);
};

// The service the play button acts on: the one last picked, else the first that can run.
function selected(project, ready) {
  const name = shared(SELECTED)?.[project.root];
  return ready.find(c => c.name === name) ?? ready[0];
}

const pick = (project, name) => setShared(SELECTED, { ...shared(SELECTED), [project.root]: name });

// A square button: play, or stop while the service runs.
function toggle(t, id, project, config, size, inBar = false) {
  const running = isRunning(keyOf(project, config.name));
  const waiting = queued().some(item => item.name === config.name && item.root === project.root);
  return div().id(id).w(size).h_full().flex().flex_none().items_center().justify_center().cursor_pointer()
    .when(inBar, el => el.rounded_r(8)).when(!inBar, el => el.rounded(8))
    .hover(s => s.bg(t.hover)).tooltip(running ? `Stop ${config.name}` : `Run ${config.name}`)
    .opacity(waiting ? 0.4 : 1)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      pick(project, config.name);
      if (running) stop(project, [config.name]).then(() => {});
      else if (!waiting) start(project, [config.name]);
      cx.notify();
    })
    .child(svg(`mods/gm-tabs/${running ? "stop" : "play"}.svg`).size(15).text_color(running ? STOP : PLAY));
}

// `small` drops the service name, for a narrow window; the tooltip then carries it.
export function runControl(launch, t, height, small = false) {
  if (!launch) return null;
  const { project, configs, file, error } = launch;
  const ready = configs.filter(c => !c.skipped);
  if (!ready.length && !error) return null;
  const current = selected(project, ready);
  const running = ready.filter(c => isRunning(keyOf(project, c.name))).length;
  const several = configs.length > 1 || Boolean(error);
  const open = () => openOverlay({ mod: "gm-tabs", kind: "popup", frame: "none", width: 260,
    height: Math.min(420, configs.length * 32 + 52), props: { launch: project } });
  return h_flex().id("run-control").h(height).flex_none().items_center().rounded(9).border_1().border_color(t.border)
    .bg("#ffffff0a").overflow_hidden().text_size(12.5).text_color(t.foreground)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(h_flex().id("run-pick").h_full().rounded_l(8).pl(10).pr(several ? 8 : 10).gap(7).items_center()
      .when(several, el => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click(open))
      .tooltip(error ?? (current ? `${small ? `${current.name}: ` : ""}${current.command.slice(0, 200)}` : file))
      .child(toolIcon(t, current))
      .when(!small, el => el.child(div().max_w(110).truncate().child(current?.name ?? "launch.json")))
      // The uneven padding centers the digit's ink, which sits left of its cell.
      .when(several && running > 0, el => el.child(h_flex().h(15).min_w(16).pl(5).pr(3).flex_none().items_center().justify_center()
        .rounded(8).bg(PLAY).text_size(10).font_semibold().text_color("#17181a").child(String(running))))
      .when(several, el => el.child(svg("mods/gm-files/chevron-down.svg").size(12).flex_none().text_color(t.dim))))
    .when(Boolean(current), el => el
      .child(div().w(1).h(height - 12).flex_none().bg(t.border))
      .child(toggle(t, "run-toggle", project, current, 32, true)));
}

export function renderServices(project, launch, t) {
  const configs = launch?.configs ?? [], ready = configs.filter(c => !c.skipped);
  const up = ready.filter(c => isRunning(keyOf(project, c.name)));
  const current = selected(project, ready);
  const all = (id, label, onClick) => div().id(id).px(8).h(22).flex().items_center().rounded(6).cursor_pointer()
    .text_size(11.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => { onClick(); cx.notify(); }).child(label);
  // The same recipe as the layout's boxes (the window's color, a light veil, the same border), opaque.
  const base = (layout()?.background ?? "#101114").slice(0, 7);
  return div().id("services").size_full().rounded(12).overflow_hidden().bg(base)
    .child(v_flex().size_full().min_h(0).p(5).rounded(12).border_1().border_color(t.border).bg("#ffffff0a")
      .text_size(12.5).text_color(t.foreground)
      .child(v_flex().id("services-list").flex_1().min_h(0).overflow_y_scroll().children(configs.map((c, i) =>
        h_flex().id(`service-${i}`).h(32).flex_none().pl(9).gap(8).items_center().rounded(8).overflow_hidden()
          .when(c === current, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
          .tooltip(c.skipped ?? c.command.slice(0, 300))
          .when(!c.skipped, el => el.cursor_pointer().on_click(() => { pick(project, c.name); closeOverlay(props().overlay); }))
          .child(toolIcon(t, c))
          .child(div().flex_1().min_w(0).truncate().text_color(c.skipped ? t.dim : t.foreground).child(c.name))
          .when(!c.skipped && up.includes(c), el => el.child(div().size(6).flex_none().rounded_full().bg(PLAY)))
          .when(Boolean(c.skipped), el => el.child(div().pr(9).flex_none().text_size(11).text_color(t.dim).child("Editor only")))
          .when(!c.skipped, el => el.child(toggle(t, `toggle-${i}`, project, c, 32))))))
      .child(div().h(1).mx(4).my(4).flex_none().bg(t.border))
      .child(h_flex().h(26).flex_none().px(1).gap(2).items_center()
        .child(div().flex_1().min_w(0).pl(8).truncate().text_size(11).text_color(t.dim).child(launch?.error ?? launch?.file ?? "Loading…"))
        .when(up.length < ready.length, el => el.child(all("run-all", "Run all", () => start(project, ready.map(c => c.name)))))
        .when(up.length > 0, el => el.child(all("stop-all", "Stop all", () => stop(project, ready.map(c => c.name)).then(() => {}))))));
}
