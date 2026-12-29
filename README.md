<h1>⏳ Token of time</h1>

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.5.2-e0794f?style=for-the-badge" alt="Version 1.5.2"></a>
  <img src="https://img.shields.io/badge/Rust-CE422B?style=for-the-badge&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
</p>

<p>
  <b>🔥 See your token spend across servers and machines as you burn them.</b>
</p>

<img src="docs/usage.gif" alt="Usage page updating live: tokens today, the last 7 days, plan cards, live requests, providers and the Logins, Models, Sessions and Projects lists">

<b>Claude subscriptions hide what you actually use, and API bills arrive a month late and split across a dozen dashboards.</b> Token of time collects model requests from your machines into one database and shows them live: tokens today, tokens a second, which machine, which project, company or personal, and what it would have cost at API prices.
  
## Quick install with Claude Code or another AI agent

Paste this prompt into Claude Code or another coding agent:

```markdown
Clone https://github.com/rollecode/token-of-time and install it by following its README.
If cargo is missing, install Rust from https://rustup.rs first.

On the machine that will host the dashboard, run scripts/install.sh server.
On each machine that runs Claude Code or other AI agents, run scripts/install.sh collector once.
Then fill in ~/.config/token-of-time/collector.toml: the server address, the token
(the ingest_token from the server's ~/.config/token-of-time/server.toml), the machine name,
and a [[profiles]] entry for each Claude Code folder (~/.claude and any others),
with team set to company or personal. Run scripts/install.sh collector again to start the collector.
If the collector is on a Mac and the server listens only on localhost,
set up the SSH tunnel described in the README's macOS collector section first.

Finally, open the dashboard at the server's listen address and check that requests appear.
Do not print any tokens in the chat.
```

## Features

### ⚡ Live

Requests show up within seconds of the reply, with a running counter for today and the rate over the last minute.

### 🏢 Company and personal

Requests are company or personal, as set in the collector config. Switch the page between Everything, Company and Personal.

### 🧮 Tokens or dollars

Tokens by default. Dollars show what the requests would cost at API list prices, so subscription use compares with paid keys.

### 📈 Last 7 days

Hourly use stacked by provider, a total under each day, and a lane per provider on its own scale, so a small provider is not lost next to Claude. Click a provider to see it alone, click more to add them, or hover one for a quick look.

### 🎯 Plans and spend

Cards for Claude plans, paid API keys and vendor bills, each switchable from the menu beside its name. A plan card shows how much of the week is used, a line of the week so far against even pace, and when it runs out at this pace. Click the line to zoom from 7 days to 3 and 1, right click to zoom out; zoomed in, the line fills the height. A spend card shows the month so far and where it is heading. OpenRouter spend is read from the key at 10-minute intervals; providers without a usage API, such as Gemini, are estimated from their bills.

### 🖥️ Logins, Projects, Models and Sessions

Lists side by side on a desktop and stacked on phones, each with Last 7 days, This month and All time toggles and a "Show all" expander:

* **Logins**: which `user@host` (such as `alice@workstation`) used what, and when each last reported. A laptop that was closed sends its backlog when it wakes up.
* **Projects**: what each project used, with its GitHub repository. The collector follows a session's folder up to its git checkout and reads the `origin` remote, so `web/js` inside a repository counts for the repository. A folder seen only through a mirror takes the repository of a project of that name. Click a name to rename it, click the repository to set or change it, and click its icon to set the color, emoji or image (PNG/JPEG/WebP under 100 kB).
* **Models**: usage per `vendor/model` (for example `anthropic/opus-5-5`, `google/gemini-4-neon-medium`, `openrouter/gemini-flash-latest`).
* **Sessions**: the 100 costliest agent sessions, each under the name given with `/rename`, else its project. A session started in the home folder shows on its own once named. Click one to see its days, models and latest requests.

### 💳 Costs

Plans, seats, API keys and prepaid credit, entered by hand with the card that pays for each. Monthly and yearly prices count on their own, usage-billed keys take a bill a month. A monthly total in euros, with the euro and dollar parts beside it, for the company card, the personal card or both. Dollars convert at the European Central Bank's daily rate unless `usd_to_eur` fixes one.

### 📱 iPhone and Mac apps

[token-of-time-ios](https://github.com/rollecode/token-of-time-ios) is a native SwiftUI app for iPhone and Mac with the same features as this dashboard. On the Mac, a mini window at phone width can be pinned above other windows. The apps sign in through `/app/signin` and keep their own section order.

### 🪟 Mini page

`/mini.html` shows today's tokens, running agents, one plan's week with where it ends at this pace, and the time left to its 5 h and weekly resets. In minitokens, the settings (the cog) have a tick for each part of the card. [minitokens](https://github.com/rollecode/minitokens) keeps it in a pinned window on macOS and Linux. It takes `token` (the read token), `seat` (a plan reading's name, the fullest Claude plan when left out) and `dashboard` (opened on a click).

### 🔔 Questions and notices

`token-of-time hooks install --config collector.toml` adds a hook to each Claude Code profile in the home directory (a `~/.claude*` folder with `settings.json` and `projects`) and keeps the rest of those files. Sessions on that machine then send their questions, permission prompts, finished turns, errors and waits for input to the server, and the mini page shows them in place of today's count. `hooks remove` takes the hook out again and `hooks status` prints one line per profile.

A question or permission prompt can be answered from the mini page, which needs the admin token. The hook waits up to 110 seconds; with no answer, or with the server out of reach, it prints nothing and Claude Code asks in the terminal as usual. An AskUserQuestion is held by its hook, so it shows in the terminal only once that wait ends.

### 🗄️ History

Requests stay in SQLite, along with a log of the batches each collector sent.

## Architecture

```mermaid
flowchart TB
    subgraph machines [Each machine]
        transcripts[(Claude Code transcripts<br/>~/.claude*/projects)] --> collect[token-of-time collect<br/>cursor kept on disk]
        others[(Usage logs, Open WebUI,<br/>Antigravity transcripts)] --> collect
    end
    subgraph hosts [Servers without a collector]
        remote[(Transcripts)] -->|token-of-time-mirror, rsync over ssh| mirror[(Local mirror)]
    end
    mirror --> collect
    collect -->|POST /api/ingest| serve
    other[Other sources<br/>API keys, plan readings] -->|POST /api/ingest, /api/snapshot| serve
    serve[token-of-time serve] --> db[(SQLite<br/>events, runs, snapshots, subscriptions, bills)]
    serve -->|REST and live events| web[Browser<br/>plain HTML, CSS and JS modules]
```

A single binary does both jobs. `serve` keeps the database and the dashboard. `collect` reads new transcript lines a few seconds apart and sends them; it only moves its place in a file after the server has stored what it sent, so an offline machine loses nothing. Requests carry a dedupe key, so a line sent twice is stored once.

## Installation

Rust 1.85 or newer.

```bash
scripts/install.sh server       # binary, web files, config with a fresh ingest token, systemd user service
scripts/install.sh collector    # first run writes the config, second run starts the service
scripts/install.sh mirror       # optional: copies transcripts from hosts listed in mirrors.txt at 5-minute intervals
```

A server you would rather not install anything on can be mirrored instead. Each line of `~/.config/token-of-time/mirrors.txt` is `name ssh-target remote-profile-dir [ssh-port]`, and the copy lands in `~/.local/share/token-of-time/mirror/<name>`. Point a collector profile at it with `machine` set to the host's name.

Put the server behind a tunnel or a reverse proxy with HTTPS before collectors on other machines talk to it, and set `read_token` if the dashboard is reachable from outside.

### macOS collector

Install Rust from https://rustup.rs and clone this repository. The collector reaches a server that listens only on localhost through an ssh tunnel, so set that up first. It needs an ssh key that logs in to the server host without a password:

```bash
sed -e "s|SERVER_HOST|server.example.com|" -e "s|SSH_PORT|22|" -e "s|HOME_DIR|$HOME|" \
  packaging/launchd/com.rollecode.token-of-time-tunnel.plist > ~/Library/LaunchAgents/com.rollecode.token-of-time-tunnel.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.rollecode.token-of-time-tunnel.plist
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8790/   # any answer means the tunnel is up
```

Then install the collector for your own login:

```bash
scripts/install.sh collector   # writes ~/.config/token-of-time/collector.toml and stops
# set server = "http://127.0.0.1:8790", token = the server's ingest_token, machine and the profiles
scripts/install.sh collector   # builds into ~/.local/bin and loads the LaunchAgent
```

To count the Antigravity CLI too, add its block to `collector.toml` and restart the collector:

```toml
[[antigravity]]
dir = "~/.gemini/antigravity-cli"
team = "personal"
```

A Mac with several users can run a single collector for all of them as a LaunchDaemon instead. It runs as root, where `~` means `/var/root`, so paths in its config are absolute, with a profile per user folder:

```bash
cargo build --release
sudo install -m 755 target/release/token-of-time /usr/local/libexec/token-of-time
sudo mkdir -p "/Library/Application Support/TokenOfTime"
sudo cp config/collector.example.toml "/Library/Application Support/TokenOfTime/collector.toml"
# edit it: dir = "/Users/<name>/.claude", state = "/Library/Application Support/TokenOfTime/cursor.json"
sudo chmod 600 "/Library/Application Support/TokenOfTime/collector.toml"
sudo cp packaging/launchd/com.rollecode.token-of-time-collect.daemon.plist /Library/LaunchDaemons/com.rollecode.token-of-time-collect.plist
sudo launchctl bootstrap system /Library/LaunchDaemons/com.rollecode.token-of-time-collect.plist
```

The Antigravity plan reading comes from running `agy usage` as the collector's own user, so it needs a collector under the login that signed in to agy. A second collector can do that next to the daemon, with its own config holding only the `[[antigravity]]` block and its own `state` file, loaded as a LaunchAgent with a different `Label`. Running both never counts a request twice, because the server drops repeated dedupe keys.

On a Mac, Antigravity requests carry the conversation's name but no tmux window: finding the window reads `/proc`, which only Linux has.

The first collector run sends the whole transcript history, which can take a few minutes for many gigabytes. Back up the database with `sqlite3 token-of-time.db ".backup <file>"`, because a plain `cp` leaves the write-ahead log behind.

## Configuration

`server.toml`:

| Key | Default | Meaning |
| --- | --- | --- |
| `listen` | `127.0.0.1:8790` | Address and port |
| `database` | `data/token-of-time.db` | SQLite file |
| `web` | `web` | Dashboard files |
| `ingest_token` | | Bearer token collectors send |
| `read_token` | none | When set, the dashboard and read API ask for it |
| `admin_token` | none | Needed to change subscriptions and bills |
| `[access]` | none | `team`, `aud` and `enforce` of a Cloudflare Access app: reads and changes then need its signed sign-in or a token |
| `usd_to_eur` | the ECB's daily rate | Rate that sums dollars into euros on the Costs page |

`collector.toml`:

| Key | Default | Meaning |
| --- | --- | --- |
| `server` | | Server address |
| `token` | | The server's `ingest_token` |
| `machine` | | Name shown on the dashboard |
| `interval_secs` | `5` | Pause between passes when nothing is left to send |
| `state` | `~/.local/state/token-of-time/cursor.json` | How far each transcript has been sent |
| `[[profiles]]` | | `name`, `dir`, `account` and `team` (`company` or `personal`) per Claude Code folder, plus `machine` for a mirrored host, `project` to file all sessions of a profile under a single project and `user` when the login is not the home folder's owner |
| `[[balances]]` | | `provider` (`openrouter`, or `openrouter-management` for a key that reads all keys), `name`, `team` and `key_file`, a file holding the API key, per key whose spend to read. A management key takes `company_keys`, words that mark a key's name as company use |
| `[[usage_logs]]` | | `name`, `path`, `team`, plus optional `account`, `machine` and `project`, per JSON Lines file another program appends a line per request to |
| `[[openwebui]]` | | `name`, `database` and `team`, plus optional `machine` and `project`: an Open WebUI database, read in place and never written |
| `[[antigravity]]` | | `dir` (`~/.gemini/antigravity-cli`) and `team`, plus optional `account` and `machine`: the Antigravity CLI's own transcripts |

A usage log line is `{"ts", "id", "provider", "model", "input", "output", "cache_read", "cache_write", "usd", "job", "project", "who"}`, with `ts` in milliseconds, `id` unique within the file and `input` not counting what was read from cache. `provider` is the one that bills the request, such as `gemini` or `openrouter`.

## API

Read endpoints take `from` and `to` in milliseconds and `scope` (`all`, `company` or `personal`). With `read_token` set, send it as `Authorization: Bearer` or `?token=`.

| Endpoint | Returns |
| --- | --- |
| `GET /api/totals` | Tokens, dollars and requests per provider and per you or bot |
| `GET /api/series?bucket=3600000` | Totals per time bucket |
| `GET /api/series/projects?bucket=3600000` | Hourly usage per project and provider for bar tooltips |
| `GET /api/machines` | Use per login (`user@host`) and provider, with the last request time |
| `GET /api/projects` | Use per project, with its GitHub repository |
| `GET /api/models` | Use per provider and model |
| `GET /api/platforms` | Use per collector source and provider |
| `GET /api/sessions` | The 100 costliest sessions, with name, project, login and first and last request |
| `GET /api/projects/looks` | The name, color, icon and repository set for each project |
| `GET /api/recent?limit=50` | Latest requests |
| `GET /api/snapshots` | Newest reading of each plan or balance |
| `GET /api/snapshots/history?name=&bucket=` | A plan's or balance's readings, the last in each bucket |
| `GET /api/live` | New requests as server-sent events |
| `GET /api/costs` | Subscriptions, bills and `usd_to_eur` |
| `POST /api/subscriptions` | `{ name, vendor, account, kind, card, price, currency, period, started, ended, notes }`, admin token required |
| `PUT /api/subscriptions/{id}` | Replaces a subscription, with the POST body |
| `DELETE /api/subscriptions/{id}` | Removes a subscription and its bills |
| `POST /api/bills` | `{ subscription_id, month, amount }`, a bill per subscription and month |
| `DELETE /api/bills/{id}` | Removes a bill |
| `PUT /api/projects/looks` | `{ project, name, color, icon, repo }`, admin token required; empty fields go back to the defaults |
| `POST /api/ingest` | `{ machine, source, events: [...] }`, ingest token required |
| `POST /api/snapshot` | `{ at, kind, name, team, data }`, ingest token required |

## Operations

```bash
# Service status and logs (Linux systemd user units)
systemctl --user status token-of-time.service token-of-time-collect.service
journalctl --user -u token-of-time.service -f
journalctl --user -u token-of-time-collect.service -f

# Safe online backup of SQLite in WAL mode (never use plain cp)
sqlite3 ~/.local/share/token-of-time/token-of-time.db ".backup /path/to/backup.db"

# Upgrade binary after pulling new commits
cargo install --locked --path . --root ~/.local
systemctl --user restart token-of-time.service token-of-time-collect.service

# macOS: status, logs and upgrade of the LaunchAgent collector
launchctl print gui/$(id -u)/com.rollecode.token-of-time-collect | grep -E "state|pid"
tail -f ~/Library/Logs/token-of-time-collect.log
cargo install --locked --path . --root ~/.local && launchctl kickstart -k gui/$(id -u)/com.rollecode.token-of-time-collect

# macOS: status, logs and upgrade of the LaunchDaemon collector
sudo launchctl print system/com.rollecode.token-of-time-collect | grep -E "state|pid"
sudo tail -f /Library/Logs/token-of-time-collect.log
cargo build --release && sudo install -m 755 target/release/token-of-time /usr/local/libexec/token-of-time \
  && sudo launchctl kickstart -k system/com.rollecode.token-of-time-collect
```

Dashboard files in `web/` are served directly from disk with `Cache-Control: no-cache`, so editing HTML, CSS or JS needs no rebuild or server restart.

## Troubleshooting

* **Collector runs but no new events appear**: check `journalctl --user -u token-of-time-collect.service` for auth (`401`) or connection errors, verify `token` in `collector.toml` matches `ingest_token` in `server.toml`, and run `token-of-time collect --once` manually.
* **Duplicate or missing history after moving a machine**: cursors live in `~/.local/state/token-of-time/cursor.json`. Deleting the cursor file forces a clean re-read; events carry a dedupe key, so re-sent lines are stored once.
* **Dashboard shows old UI after a deploy behind a CDN**: purge the CDN cache for your domain if it ignores `Cache-Control: no-cache`.
* **Mac collector sends nothing from a user folder**: a LaunchDaemon runs as root, so a `~` path in its config points at `/var/root`. Write `/Users/<name>/...` instead.
* **Remote collector over SSH tunnel stalls**: restart the tunnel unit (systemd or `launchctl kickstart` on macOS). The collector keeps its cursor and catches up automatically once the tunnel is back.
* **Project icons rejected**: icons must be PNG, JPEG or WebP under 100 kB; SVG uploads are refused.

## Development

```bash
cp config/server.example.toml config/server.toml
cp config/collector.example.toml config/collector.toml
cargo run -- serve                 # http://127.0.0.1:8790
cargo run -- collect --once        # send everything new, then stop
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
node --test tests/live.test.mjs
```

Provider logos are from [LobeHub Icons](https://github.com/lobehub/lobe-icons).
