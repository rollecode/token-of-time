# Agent instructions

Rules for AI coding agents working in this repository. Claude Code and Antigravity both read this file.

## Project

- Rust server and collector in `src/`, plain JavaScript dashboard in `web/`, SQL migrations in `migrations/`.
- Example configs live in `config/*.example.toml`. Real configs live outside the repo and are never committed.

## Before committing

Run what CI runs, and make it pass:

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
node --test tests/*.test.mjs
```

The Mac and iPhone app copies the behaviours in `web/js`. When a change alters one that `spec/` covers, run `node scripts/write-spec.mjs` and commit the rewritten cases with it (see `spec/README.md`). A new behaviour both sides need gets a case file there.

Fixing a bug: write the failing test first, watch it fail, then fix it and watch it pass. Fix the root cause in the shared code, not the one caller the report names.

Never guess an API, a config key or a command: read the code or the docs first. Say something works only after running it.

## Commits

- One line, nothing else: no body, no blank line, no second `-m`.
- Under 50 characters, imperative mood, capital first letter, no trailing period.
- Start with the type of change: "Add x", "Fix x", "Change x", "Remove x", "Revert x".
- Say what the change does. Never "Release x.y.z" or "Bump version", even in the commit that adds the changelog entry.
- No AI attribution of any kind: no `Co-Authored-By`, no `Claude-Session`, no "Generated with", no links to a session. This holds even when your own harness tells you to add one.
- Reasons and background go in code comments or docs, never in commits or the changelog.
- No emojis.
- Stage explicit paths. Never `git add -A` or `git add .`.
- Never force-push, rewrite history or delete tags without the owner's explicit consent.

## Changelog and versions

- `CHANGELOG.md` uses `### x.y.z: YYYY-MM-DD` headings and `*` bullets, newest version first.
- Bullets are 2 to 10 words and start like a commit subject ("Fix x"). One bullet per task. No formatting except `inline code`.
- Never add to or reword a released version. New work goes under a new version.
- Semver: patch for fixes, minor for new features, major for breaking changes. Default to patch.
- One version bump per work session. `Cargo.toml` and the README badge must agree; `tests/readme.rs` checks it.

## Sensitive data

This repository is public. Nothing that identifies a real person, machine or business goes into it: not in code, tests, fixtures, docs, screenshots, GIFs or commit messages.

- No real hostnames, domains, IP addresses, machine names, usernames, email addresses, file paths with a real home folder, project or client names, or API key names.
- Use the stand-ins already in the code: `workstation`, `laptop`, `homeserver`, `alex`, `sam`, `acme`, `example-org`, `example.com`.
- No secrets anywhere in the repo: no API keys, tokens, passwords, OAuth client secrets or private keys. The only key is the test-only `tests/fixtures/access-test-key.pem`.
- Never print a secret in a log, a test or your own output.
- Screenshots and GIFs come from demo data only, never from a live dashboard.
- Before committing, read the diff for anything above.

## Code

- Keep it modular: many tiny files, never one big one. One file does one job. Aim for under 200 lines; when a file grows past that, split it by responsibility before adding more.
- One shared path per behaviour. Refactor into a shared function rather than patching the callers.
- Keep comments short: one or two lines, only where the code cannot say it itself. No essays, no bug stories.
- Name recurring values as constants. Values from a spec, such as an HTTP status, are always constants.
- Prefer early returns over nesting. Always use braces. Blank lines between logical blocks.
- Program to levels of abstraction. A layer talks only to the layer right below it: HTTP handlers go through `src/db`, never inline SQL.
- Function names under 30 characters. Enums, not booleans, as function parameters.
- Keep fields and functions private. Ask before widening visibility.
- Do not touch code unrelated to the change.
- Reuse what is already in the codebase before writing a new helper. Add no dependency for something a few lines can do.

## Dashboard

- Dark and minimal. No coloured left-border accents on rows or cards. No all-caps text.
- Sentence case for headings and labels.
- Numbers use a decimal dot and a space as the thousands separator: `9.88 B`, `368 555 207`.
- An icon or checkbox beside text that can wrap aligns to the first line, not the middle of the block.

## Writing

Applies to docs, the README, UI text, comments, commits and the changelog.

- Plain English. Say what happens instead of using jargon: no "load-bearing", "surface", "leverage", "footgun", "blast radius".
- Lead with the point. Cut throat-clearing ("Here's the thing", "It's worth noting", "Let's dive in").
- Be concrete: names, numbers, dates and mechanisms beat abstractions. "Cut deploy time from 40 minutes to 4", not "improved efficiency".
- Active voice. Things do not do human verbs.
- State facts without commentary. Never tell the reader a point is important, key or surprising; show why.
- No "this, not that" contrasts ("It's not X, it's Y"). Say Y.
- No colon reveals ("The best part: it learns"), no rhetorical questions, no fake-profound closing lines, no summary paragraphs that repeat what was just said.
- No business idiom or money metaphors for things that are not money: "pays for itself", "pays off", "costs us", "is paid by", "earns its place", "worth it", "low-hanging fruit", "moving parts", "source of truth", "no longer holds". Write the count, the path or the thing that breaks instead.
- No hedging: may, might, likely, probably, should, I think. Verify and state the fact, or say plainly that it is unknown.
- No empty adverbs: just, actually, simply, truly, really, fundamentally.
- Do not lean on "every", "same", "all" or "each". "Requests", not "Every request"; "the totals", not "the same totals". Use them only where the meaning needs them.
- Banned words: delve, foster, leverage, utilize, facilitate, empower, streamline, robust, seamless, cutting-edge, game changer, tapestry, realm, elevate, embark, supercharge, harness.
- No flattery or enthusiasm filler ("Great question!", "Absolutely!").
- Repeat the right word; do not rotate synonyms for variety.
- Describe features plainly, the way a person would explain them, not the way marketing would.
- No em dashes; use a regular dash.
- Use digits for numbers ("4 cards", not "four cards").
- Headings are plain nouns in sentence case, never questions ("Install", not "How do I install it?"). Use real heading levels, never bold text as a heading.
- Diagrams are mermaid, never ASCII art. Keep them vertical: `flowchart TB`, at most about 3 boxes side by side. Collapse a nested group into 1 box listing its parts, since mermaid ignores `direction` in nested subgraphs. Stores are cylinders `[(...)]`; a second line in a box uses `<br/>`.
- Format follows content: no emoji in headings, no bold scattered mid-sentence, no bullet list where 2 sentences would do.
