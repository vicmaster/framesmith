# Installing framesmith

framesmith is an MCP server. It needs Node 22.12 or newer, and a Chrome, Chromium or Edge for screenshots (it uses the one you have; with none, it downloads Chrome once).

## One command

```bash
npx framesmith install
```

It lists the MCP clients it finds on your machine, asks which to set up, adds framesmith to each, and then checks that it works by starting the server and rendering a small canvas. It ends with **Ready** and the first thing to ask your agent, or with the exact problem and how to fix it.

Restart the clients it set up afterwards, so they load framesmith.

### What it sets up

| Client | How | Where |
|---|---|---|
| Claude Code | `claude mcp add --scope user` | your user config, so every project has it |
| Codex | `codex mcp add` | `~/.codex/config.toml` |
| Cursor | edits the file | `~/.cursor/mcp.json` |
| Windsurf | edits the file | `~/.codeium/windsurf/mcp_config.json` |
| VS Code | edits the file | `mcp.json` in your VS Code user folder (`~/Library/Application Support/Code/User/` on macOS, `~/.config/Code/User/` on Linux, `%APPDATA%\Code\User\` on Windows) |
| Claude Desktop | edits the file | `claude_desktop_config.json` in `~/Library/Application Support/Claude/` (macOS) or `%APPDATA%\Claude\` (Windows) |
| Gemini CLI | edits the file | `~/.gemini/settings.json` |
| Zed | prints a snippet | Zed's settings allow comments, so framesmith never edits them: paste the snippet into `~/.config/zed/settings.json` |

Every client gets the same server: `npx -y framesmith`. When framesmith finds an installed browser, it also writes its path as `FRAMESMITH_CHROME_PATH` in the entry, because clients often start servers with a minimal environment.

### It never damages a config file

- It backs the file up first, next to it, as `<file>.framesmith-backup-<date>-<time>`.
- It changes only the `framesmith` entry. Your other servers and settings stay as they were.
- A file that is not strict JSON (comments, trailing commas) is left untouched: framesmith prints the snippet to paste instead.
- A client whose config is not where framesmith expects is reported, with the snippet, never guessed.
- Running it again changes nothing when framesmith is already set up.

### Flags

| Flag | What it does |
|---|---|
| `--client <name>` | Set up only this client. Repeat it for more. Names: `claude-code`, `codex`, `cursor`, `windsurf`, `vscode`, `claude-desktop`, `gemini`, `zed`. |
| `--yes` (or `-y`) | Set up every client found, without asking. |
| `--dry-run` | Print every change, write nothing (`update` takes it too). |

Run from a script (no terminal), `install` never asks: pass `--client` or `--yes`.

`install` and `doctor` exit `0` when framesmith is ready and `1` when something is wrong (a client it could not set up, a failed render). A bad flag, or no terminal and neither `--client` nor `--yes`, exits `2`.

## Check it works

```bash
npx framesmith doctor
```

Checks your Node version, finds the browser, renders a canvas through the server, and lists each client it finds and whether framesmith is set up in it. Run it whenever screenshots fail.

## Update

```bash
npx framesmith update
```

Clients start framesmith with `npx`, which keeps using the copy it cached the first time. `update` removes framesmith from the npx cache, so each client fetches the latest version on its next start. Restart your clients afterwards. `--dry-run` shows what it would remove.

## Uninstall

```bash
npx framesmith uninstall
```

Removes only the `framesmith` entries, from the clients you pick (`--client`, `--yes` and `--dry-run` work as for `install`). Your canvases stay in `~/.framesmith/`.

## By hand

Any MCP client that runs stdio servers can run framesmith. Point it at:

```
npx -y framesmith
```

The README's [Installation](../README.md#installation) section has the config block for each client.
