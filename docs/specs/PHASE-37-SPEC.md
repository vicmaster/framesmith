# Phase 37: Easy to find, easy to install, works the first time

> Spec-driven breakdown, borrowing spec-kit's flow: **Specify → Clarify → Plan → Tasks → Analyze**.
> This is a planning artifact, not code. File and symbol references verified against `src/` at commit c9a08c3 (Phase 36 complete) on 2026-12-13.
> Sources:
> 1. The README and `package.json` as they stand at c9a08c3.
> 2. Current install docs of the MCP clients framesmith supports, the official MCP registry, and Claude Code plugins (read 2026-12-13).
> 3. How two other design tools for agents install: one ships an installer command that detects your coding tools; the other ships a desktop app that registers a native MCP server with each client.
> 4. npm download counts on 2026-12-13: 1,322 in the last month, 535 in the last week.

---

## 1. SPECIFY

### Problem

The only goal of this phase is more people using framesmith. Three things stand in the way, in the order a new user meets them.

1. **Hard to find.** framesmith is listed nowhere people look for MCP servers: not the official MCP registry, not a client's gallery, not Anthropic's directory. You find it by GitHub or npm search.
2. **Hard to install.** The README asks you to edit a config file by hand, with one block per client (Claude Code, Codex, Cursor, Windsurf, VS Code). The install section starts at line 95, after about 1,000 words.
3. **Slow the first time.** framesmith depends on the full `puppeteer` package, whose `postinstall` (`node install.mjs`) downloads Chrome and a headless shell into `~/.cache/puppeteer` (615 MB on this machine). So the first `npx -y framesmith` downloads hundreds of megabytes before the client sees a server, even when Chrome is already installed. The same cache is what disk pressure evicts, which broke screenshots repeatedly on this machine until `FRAMESMITH_CHROME_PATH` was set by hand (`chromeExecutablePath`, `src/screenshot.ts:13`).

The README also makes framesmith hard to understand at a glance. It is 30,442 words, and 23,479 of them (77%) are the tool reference. A visitor has to scroll past most of that to see what framesmith is, how to install it, and what to ask for first. Its relative links also break on npmjs.com, because `package.json` has no `repository` field.

### Goals

- A new user goes from "never heard of it" to a first screenshot in under 5 minutes, in every client we can test.
- One command installs framesmith into every client on the machine, and finishes by proving it works.
- No Chrome download when a Chrome, Edge or Chromium is already installed.
- framesmith is listed in the official MCP registry and in Anthropic's directory (as a Claude plugin), and the README has one-click buttons where a client supports them.
- The README tells a visitor what framesmith is, how to install it and what to ask first, in a few screens. The reference moves to `docs/`.
- Every install path runs the same server (`npx -y framesmith`), so framesmith stays the same in every client.

### User stories

- **US1:** I use Cursor and Claude Code. I run `npx framesmith install`, pick both, and it tells me framesmith works and what to ask first.
- **US2:** I have Chrome. Installing framesmith downloads no browser.
- **US3:** I land on the README from a link. In one screen I know what framesmith does and how to install it.
- **US4:** I'm a PM in Cowork. I find framesmith in Anthropic's directory and install it from there.
- **US5:** I use VS Code. I click "Install in VS Code" in the README and it's set up.
- **US6:** framesmith shipped a new version. `npx framesmith update` gets it.

### Functional requirements

**Slice A: no Chrome download when a browser is installed**

| # | Requirement | Check |
|---|---|---|
| FR-A1 | Depend on `puppeteer-core` instead of `puppeteer`, so installing framesmith downloads no browser. | Unit: `package.json` has no `puppeteer`; a guard fails on an import of `puppeteer`. |
| FR-A2 | Find a browser in this order: `FRAMESMITH_CHROME_PATH`, then `PUPPETEER_EXECUTABLE_PATH`, then an installed Chrome, Chrome for Testing, Chromium or Edge at the standard paths for macOS, Linux and Windows, then a browser already in the Puppeteer cache. | Unit: each step with a faked file system. |
| FR-A3 | When none is found, the first render downloads Chrome once with `@puppeteer/browsers` into `~/.framesmith/browsers/` (honouring `FRAMESMITH_HOME`), outside the cache disk pressure evicts. The render that triggers it says what is happening and how long it may take. | Browser test with an empty fake home, run only in the full tier. |
| FR-A4 | The launch error names every place it looked, in order, and the two fixes (install Chrome, or set `FRAMESMITH_CHROME_PATH`). | Unit. |

**Slice B: `npx framesmith install`**

| # | Requirement | Check |
|---|---|---|
| FR-B1 | `framesmith install` finds the clients on the machine, lists them, and adds framesmith to the ones you pick: Claude Code and Codex through their own CLIs (`claude mcp add --scope user`, `codex mcp add`); Cursor, Windsurf, VS Code, Claude Desktop and Gemini CLI by editing their config file. | Unit: each client against fixture config files in a temp home; fake `claude` and `codex` programs (as `test/fake-cli.ts` does). |
| FR-B2 | Editing a config file never loses what is there. It backs the file up first, changes only the `framesmith` entry, and leaves a file that does not parse as strict JSON untouched, printing the snippet to paste instead (VS Code and Zed allow comments). | Unit: a file with other servers, a file with comments, a missing file. |
| FR-B3 | It writes the browser it found (slice A) as `FRAMESMITH_CHROME_PATH` in each client's entry, because clients start servers with a minimal environment. | Unit. |
| FR-B4 | It finishes by starting the server it just configured, rendering one small canvas in a throwaway home, and printing either "Ready" with the first thing to ask, or the exact problem and fix (Node too old, no browser, a client config it could not write). `framesmith doctor` runs the same check on its own. | e2e. |
| FR-B5 | `framesmith uninstall` removes only the `framesmith` entries it can find. `framesmith update` clears framesmith from the npx cache so each client's next start fetches the latest version, then tells you to restart your clients. | Unit and e2e. |
| FR-B6 | Flags for scripts: `--client <name>` (repeatable), `--yes`, `--dry-run` (prints every change, writes nothing). Run without a terminal, it never prompts and needs `--client` or `--yes`. | Unit. |
| FR-B7 | Zed and any client not listed: `install` prints the snippet and the file to paste it into. | Unit. |

**Slice C: a README that sells, and docs that teach**

| # | Requirement | Check |
|---|---|---|
| FR-C1 | The README shrinks to what a visitor needs, about 1,500 words, in this order: one line on what framesmith is; the hero image; install (`npx framesmith install`, the one-click buttons, a link to other ways); the first thing to ask your agent; what you get, as a short list linking into the docs; the gallery; links to the docs; license. | `test-readme-shape.ts`: under 2,000 words, `npx framesmith install` in the first 60 lines, every link resolves. |
| FR-C2 | The reference moves out, unchanged in content: the tool reference and the sections about node types, icons, controls, components and the rest to `docs/REFERENCE.md`; the viewer to `docs/VIEWER.md`; choosing who does the critique and the images to `docs/AI-PROVIDERS.md`; the per-client config blocks to `docs/INSTALL.md`; development to `CONTRIBUTING.md`. Old README anchors that other files link to are updated. | `test-discoverability.ts` reads `docs/REFERENCE.md` where it read the README; a link checker over README and `docs/*.md`. |
| FR-C3 | One-click buttons for Cursor and VS Code, through each editor's https install page, since GitHub strips `cursor:` and `vscode:` links. Each runs `npx -y framesmith`. | Manual click-through in slice E; unit: the encoded config decodes to the README's command. |
| FR-C4 | `package.json` gains `repository`, `homepage` and `bugs`, so links work on npmjs.com, and `files` ships the new docs the README links to. | Unit. |
| FR-C5 | The docs-steward and the cold-reader both run on the new README and `docs/INSTALL.md`: a stranger must be able to install from them without the code. | Manual, before the slice C PR. |

**Slice D: listed where people look**

| # | Requirement | Check |
|---|---|---|
| FR-D1 | The official MCP registry: `package.json` gains `mcpName` (`io.github.vicmaster/framesmith`), and a `server.json` describes the npm package and its optional environment variables. The release steps say to publish it with `mcp-publisher` after `npm publish`. | Unit: `server.json` validates against the registry schema and matches `mcpName` and the version. |
| FR-D2 | A Claude plugin from this repo: `.claude-plugin/marketplace.json` and `plugin.json`, and a `.mcp.json` that runs exactly `npx -y framesmith`, so a user who also ran `claude mcp add` gets one server, not two. `framesmith install` offers Claude Code users the plugin or `claude mcp add`. | Unit: the files parse, and the plugin's command equals the README's. Manual: install from the marketplace in a clean Claude Code. |
| FR-D3 | The plugin carries no capability only Claude gets: no skill, hook or agent in this phase. | Review. |
| FR-D4 | Victor submits the plugin to Anthropic's directory (it needs a paid plan and a person reviews it). | Manual. |

**Slice E: the first run, timed**

| # | Requirement | Check |
|---|---|---|
| FR-E1 | For each client on the test machine (Claude Code, Codex, Claude Desktop in Cowork), start from a clean home and an empty npx cache, follow the README, and time it to the first screenshot. Every one is under 5 minutes, or the PR says why. | Manual; report in `docs/launch/` (local) and the PR. |
| FR-E2 | The clients not on the test machine (Cursor, Windsurf, VS Code, Gemini CLI) are covered by the fixture tests of slice B, and the PR says they were not run live. | Review. |

### Non-goals (explicit scope cuts)

- **A marketing site.** It is Phase 38: a real page for framesmith, designed in framesmith from a direction, with the README pointing to it. It needs this phase's install story and docs to point at, and the hosting and domain are Victor's call there.
- **No Node requirement removed.** A native binary or a desktop app is what reaches people who never open a terminal. It is a project of its own. Slice E shows whether Node is what actually stops people.
- **No `.mcpb` bundle.** Anthropic's directory no longer accepts them and says a local server should ship inside a plugin, which slice D does.
- **No hosted remote server.** It would reach clients that only take remote servers, but it is a different product, not an install method.
- **No new docs site generator.** The docs stay Markdown in the repo, which GitHub renders.

---

## 2. CLARIFY (forks: decisions)

| Fork | Decided | By |
|---|---|---|
| Our own installer, or point at an existing multi-client one | Our own. The best-known one does not cover Windsurf, and none can check the browser or prove the install by rendering. | Evidence: the tools' docs, 2026-12-13. |
| What the installer writes | `npx -y framesmith`, the command the README already gives. Existing installs, the plugin and the buttons then match, and Claude Code treats the plugin and a `claude mcp add` entry as one server. | Evidence: Claude Code's MCP docs (a plugin server with the same command as a configured one is a duplicate and is dropped). |
| Keeping clients up to date | `framesmith update` clears framesmith from the npx cache. Writing `framesmith@latest` would make every client start depend on the network. | Evidence: npx keeps using a cached version (seen when 2.8.0 shipped). |
| How to stop the Chrome download | Switch to `puppeteer-core` and find an installed browser first. Setting `PUPPETEER_SKIP_DOWNLOAD` cannot work, because an `npx` user never gets to set it before the install runs. | Evidence: `puppeteer` 26.0.0 runs `node install.mjs` on install. |
| Where a downloaded Chrome lives | `~/.framesmith/browsers/`. The Puppeteer cache is what disk pressure kept evicting. | Evidence: the Chrome render path incidents on this machine. |
| Which clients the installer covers | Claude Code, Codex, Cursor, Windsurf, VS Code, Claude Desktop, Gemini CLI by default, and a printed snippet for Zed and others. | The five the README covers today, plus the two most common clients it doesn't. |
| A plugin skill | None in this phase. A skill would be a feature only Claude has, and the server's own instructions already teach the loop to every client. | Victor: framesmith stays the same in every client. |
| One reference file or several | One `docs/REFERENCE.md`. The discoverability test then reads one file where it read the README, and the existing anchors survive. | Code precedent: `test-discoverability.ts` reads one file. |

---

## 3. PLAN (technical: mapped to real symbols)

- **`src/screenshot.ts`:** `chromeExecutablePath` (`:13`) becomes a `findBrowser()` that walks FR-A2's order, in a new `src/browser.ts`; the launch (`:31`) uses `puppeteer-core`; the error (`:42`) lists every place tried. The on-demand download uses `@puppeteer/browsers`. Everything that imports `puppeteer` (`screenshot.ts`, `import.ts` through `withPage`, the tests) switches to `puppeteer-core`.
- **`src/index.ts`:** `CLI_COMMANDS` (`:3096`) gains `install`, `uninstall`, `update` and `doctor`, dispatched to `runCli` in `src/cli.ts` (`:127`), which hands them to a new `src/install.ts`: a table of clients (name, how to detect it, config path per OS, config shape, or the CLI to call), a JSON merge with a backup, and the render check (it spawns `dist/index.js` as an MCP client would, as the e2e tests do).
- **Docs:** README is rewritten; `docs/REFERENCE.md`, `docs/VIEWER.md`, `docs/AI-PROVIDERS.md`, `docs/INSTALL.md` and `CONTRIBUTING.md` take the moved sections; `test/unit/test-discoverability.ts` reads `docs/REFERENCE.md` (`:28`); `test/unit/test-ops-parser.ts` keeps its cases, with comments pointing at the reference.
- **Listings:** `server.json` at the repo root; `.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json` and `.mcp.json`. CLAUDE.md's release steps gain the `mcp-publisher` step.
- **Agent surfaces:** the `init` tool and `INSTRUCTIONS` gain one line: if screenshots fail, run `npx framesmith doctor`. GUIDELINES says the same.

---

## 4. TASKS

| Slice | PR | Contents |
|---|---|---|
| A | 1 | `puppeteer-core`, `findBrowser`, the on-demand download, the error message, tests |
| B | 2 | `install`, `uninstall`, `update`, `doctor`, the client table, fixture tests, `docs/INSTALL.md` started |
| C | 3 | README rewrite, the reference moved to `docs/`, buttons, `package.json` fields, discoverability retargeted, docs-steward and cold-reader |
| D | 4 | `server.json` and `mcpName`, the Claude plugin files, the release step; the directory submission follows by Victor |
| E | 5 | The timed first run per client, the report, VISION ticks |

---

## 5. ANALYZE (risks and checks)

- **A wrong browser path breaks every screenshot.** `findBrowser` checks that the file exists and is executable before returning it, and `doctor` renders for real. An old Chrome that `puppeteer-core` cannot drive is reported with its version, and the fix (update Chrome, or let framesmith download one) is in the error.
- **The installer damages a user's config.** It backs up every file it edits, touches only the `framesmith` entry, refuses files it cannot parse strictly, and `--dry-run` shows every change first.
- **Client config locations change.** They live in one table, and the fixture tests pin each one. A client whose file is not where the table says is reported, with the snippet, never guessed.
- **The README rewrite loses information.** Content moves unchanged; the discoverability test follows it to `docs/REFERENCE.md`; the link checker fails on a broken anchor; the docs-steward checks the docs against the code.
- **npm readers lose the reference.** With `repository` set, npmjs.com resolves the README's relative links to GitHub, and slice C checks that on the package page after the release.
- **The plugin and an existing install collide.** Both run exactly `npx -y framesmith`, which Claude Code treats as one server. `docs/INSTALL.md` still says to pick one, because the plugin's tool names differ and permission rules written for the old names would not match.
- **The 5-minute bar hides a slow network.** Slice E records the download size and time separately from the steps a user takes.
- **Adoption does not move.** Downloads are counted weekly from the npm API after each slice ships, against the 535 a week before this phase. The no-Node path is the next lever if slice E shows Node stopping people.
