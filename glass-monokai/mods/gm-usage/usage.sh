#!/bin/sh
# Rate limits for the Usage panel. Prints one JSON line:
#   {"claude": {...} | null, "codex": {...} | null}
# - Claude Code: ~/.claude/usage.json, which your statusline has to write (see the README).
# - Codex: the newest `rate_limits` in the recent sessions under ~/.codex/sessions.
# Reads local files only: no credentials, no network. Needs jq.

claude='null'
f="$HOME/.claude/usage.json"
if [ -s "$f" ]; then
  claude=$(jq -c '.' "$f" 2>/dev/null) || claude='null'
  [ -n "$claude" ] || claude='null'
fi

codex='null'
dir="$HOME/.codex/sessions"
if [ -d "$dir" ]; then
  for file in $(find "$dir" -name '*.jsonl' -type f 2>/dev/null | sort -r | head -5); do
    line=$(tail -c 300000 "$file" 2>/dev/null | grep -a '"rate_limits":{' | tail -1)
    [ -n "$line" ] || continue
    codex=$(printf '%s\n' "$line" | jq -c '(.payload.rate_limits // .rate_limits) as $r
      | select($r != null)
      | {plan: $r.plan_type, at: .timestamp, primary: $r.primary, secondary: $r.secondary}' 2>/dev/null)
    [ -n "$codex" ] && break
    codex='null'
  done
fi

printf '{"claude":%s,"codex":%s}\n' "$claude" "$codex"
