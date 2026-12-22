#!/bin/sh
# Claude Code and Codex hook: notes each running sub-agent on the Herdr terminal of its agent,
# as a label "glass.sub.<id>=<name>", which the Glass Monokai sidebar draws as a branch.
# Silent and always successful: a hook must never get in the agent's way.
[ -n "$HC_TERMINAL_ID" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
hc=$(command -v hc || echo "$HOME/.local/bin/hc")
input=$(cat)
field() { printf '%s' "$input" | jq -r "$1 // empty" 2>/dev/null; }
id=$(field .agent_id | tr -cd 'A-Za-z0-9_-')

case $(field .hook_event_name) in
  SubagentStart)
    [ -n "$id" ] || exit 0
    name=$(field .agent_type | tr -d '\n')
    "$hc" label "$HC_TERMINAL_ID" "glass.sub.$id=${name:-subagent}" ;;
  SubagentStop)
    [ -n "$id" ] && "$hc" label "$HC_TERMINAL_ID" "glass.sub.$id=" ;;
  SessionStart|SessionEnd)
    # Branches left over by a session that was closed midway. A compaction keeps them.
    [ "$(field .source)" = compact ] && exit 0
    "$hc" get "$HC_TERMINAL_ID" \
      | jq -r '.labels // {} | to_entries[] | select((.key | startswith("glass.sub.")) and .value != "") | .key' \
      | while read -r key; do "$hc" label "$HC_TERMINAL_ID" "$key="; done ;;
esac >/dev/null 2>&1
exit 0
