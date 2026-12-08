#!/bin/sh
# Install the server or the collector for the current user.
#   scripts/install.sh server      binary, web files, config and a systemd user service
#   scripts/install.sh collector   binary, config and a systemd user service, or a LaunchAgent on macOS
#   scripts/install.sh mirror      a timer that copies transcripts from the hosts in mirrors.txt
set -eu

ROLE="${1:-}"
REPO_DIR=$(cd "$(dirname "$0")/.." && pwd)
PREFIX="${PREFIX:-$HOME/.local}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/token-of-time"
SHARE_DIR="$PREFIX/share/token-of-time"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

case "$ROLE" in
  server|collector|mirror) ;;
  *) echo "Usage: $0 server|collector|mirror"; exit 1 ;;
esac

if [ "$ROLE" = mirror ]; then
  mkdir -p "$PREFIX/bin" "$CONFIG_DIR" "$UNIT_DIR"
  cp "$REPO_DIR/scripts/mirror.sh" "$PREFIX/bin/token-of-time-mirror"
  if [ ! -f "$CONFIG_DIR/mirrors.txt" ]; then
    printf '# name ssh-target remote-profile-dir [ssh-port]\n' > "$CONFIG_DIR/mirrors.txt"
    echo "Wrote $CONFIG_DIR/mirrors.txt. Add a line per host, and a collector profile with machine set for each."
  fi
  cp "$REPO_DIR/packaging/systemd/token-of-time-mirror.service" "$REPO_DIR/packaging/systemd/token-of-time-mirror.timer" "$UNIT_DIR/"
  systemctl --user daemon-reload
  systemctl --user enable --now token-of-time-mirror.timer
  echo "Mirroring every 5 minutes. Logs: journalctl --user -u token-of-time-mirror"
  exit 0
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Token of time is built from source and needs Rust: https://rustup.rs"
  exit 1
fi

echo "Building..."
cargo install --locked --quiet --path "$REPO_DIR" --root "$PREFIX"
mkdir -p "$CONFIG_DIR"
chmod 700 "$CONFIG_DIR"

if [ "$ROLE" = server ]; then
  mkdir -p "$SHARE_DIR"
  rm -rf "$SHARE_DIR/web"
  cp -R "$REPO_DIR/web" "$SHARE_DIR/web"
  if [ ! -f "$CONFIG_DIR/server.toml" ]; then
    TOKEN=$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n')
    sed -e "s|^database = .*|database = \"$SHARE_DIR/token-of-time.db\"|" \
        -e "s|^web = .*|web = \"$SHARE_DIR/web\"|" \
        -e "s|^ingest_token = .*|ingest_token = \"$TOKEN\"|" \
        "$REPO_DIR/config/server.example.toml" > "$CONFIG_DIR/server.toml"
    echo "Wrote $CONFIG_DIR/server.toml. Collectors need its ingest_token."
  fi
  mkdir -p "$UNIT_DIR"
  cp "$REPO_DIR/packaging/systemd/token-of-time.service" "$UNIT_DIR/"
  systemctl --user daemon-reload
  systemctl --user enable token-of-time.service
  systemctl --user restart token-of-time.service
  echo "Server running. Logs: journalctl --user -u token-of-time -f"
  exit 0
fi

if [ ! -f "$CONFIG_DIR/collector.toml" ]; then
  sed "s|^machine = .*|machine = \"$(hostname -s)\"|" "$REPO_DIR/config/collector.example.toml" > "$CONFIG_DIR/collector.toml"
  echo "Wrote $CONFIG_DIR/collector.toml. Set server, token and profiles, then run this again."
  exit 0
fi

if [ "$(uname)" = Darwin ]; then
  AGENT="$HOME/Library/LaunchAgents/com.rollecode.token-of-time-collect.plist"
  sed "s|HOME_DIR|$HOME|g" "$REPO_DIR/packaging/launchd/com.rollecode.token-of-time-collect.plist" > "$AGENT"
  launchctl unload "$AGENT" 2>/dev/null || true
  launchctl load "$AGENT"
  echo "Collector running. Logs: ~/Library/Logs/token-of-time-collect.log"
  exit 0
fi

mkdir -p "$UNIT_DIR"
cp "$REPO_DIR/packaging/systemd/token-of-time-collect.service" "$UNIT_DIR/"
systemctl --user daemon-reload
systemctl --user enable token-of-time-collect.service
systemctl --user restart token-of-time-collect.service  # enable --now leaves an old binary running
echo "Collector running. Logs: journalctl --user -u token-of-time-collect -f"
