// Where the next service's pane goes, so that the services form a grid. Slots: 0 top left,
// 1 top right, 2 bottom right, 3 bottom left; from the fifth on, each splits one of those.
const PLAN = [null, [0, "right"], [1, "down"], [0, "down"]];

// `group`: the panes already open, as { pane, slot }. Answers the new pane's slot, the pane
// it splits (null: none yet) and the direction.
export function placement(group) {
  let slot = 0;
  while (group.some(t => t.slot === slot)) slot++;
  if (!group.length) return { slot, beside: null, direction: null };
  const [target, direction] = PLAN[slot] ?? [slot % 4, "right"];
  const found = group.find(t => t.slot === target);
  // Its neighbor was stopped: split the newest pane, side by side when it is alone.
  return found
    ? { slot, beside: found.pane, direction }
    : { slot, beside: group.at(-1).pane, direction: group.length === 1 ? "right" : "down" };
}
