#!/bin/sh
# Copy Claude Code transcripts from other hosts over ssh, so one collector can read them.
# Each line of the list: <name> <ssh target> <remote profile dir> [ssh port]
#   crm-host crm.example.com /home/alex/.claude
# Files land in <mirror dir>/<name>/projects and /sessions, ready for a collector profile with machine set.
set -eu

LIST="${1:-${XDG_CONFIG_HOME:-$HOME/.config}/token-of-time/mirrors.txt}"
DEST="${2:-$HOME/.local/share/token-of-time/mirror}"

grep -v '^\s*#' "$LIST" | while read -r name target dir port; do
  [ -n "$name" ] || continue
  mkdir -p "$DEST/$name/projects"
  # Without a port, ssh keeps the one from ~/.ssh/config.
  rsh="ssh -o BatchMode=yes -o ConnectTimeout=10${port:+ -p $port}"
  # Transcripts only grow, so appending is enough and keeps the collector's offsets valid.
  rsync -a --append-verify --timeout=60 -e "$rsh" \
    --include='*/' --include='*.jsonl' --exclude='*' --prune-empty-dirs \
    "$target:$dir/projects/" "$DEST/$name/projects/" </dev/null || echo "Could not mirror $name from $target" >&2
  # Running sessions' records, for the names given with /rename. Never the .key files beside them.
  mkdir -p "$DEST/$name/sessions"
  rsync -a --delete --timeout=60 -e "$rsh" --include='*.json' --exclude='*' \
    "$target:$dir/sessions/" "$DEST/$name/sessions/" </dev/null 2>/dev/null || true
done
