# Installing framesmith

framesmith is an MCP server. It needs Node 22.12 or newer, and a Chrome, Chromium or Edge for screenshots. You don't need to install one: framesmith uses the one you have. On a machine with none, the first render downloads Chrome by itself, once (about 200 MB, into `~/.framesmith/browsers/`), without asking. Offline, that render fails with an error that says to install Chrome or set `FRAMESMITH_CHROME_PATH`.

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
| Codex | `codex mcp add`, then `startup_timeout_sec = 60` in framesmith's entry (a margin for the first start, which also downloads framesmith) | `~/.codex/config.toml` |
| Cursor | edits the file | `~/.cursor/mcp.json` |
| Windsurf | edits the file | `~/.codeium/windsurf/mcp_config.json` |
| VS Code | edits the file | `mcp.json` in your VS Code user folder (`~/Library/Application Support/Code/User/` on macOS, `~/.config/Code/User/` on Linux, `%APPDATA%\Code\User\` on Windows) |
| Claude Desktop | edits the file | `claude_desktop_config.json` in `~/Library/Application Support/Claude/` (macOS) or `%APPDATA%\Claude\` (Windows) |
| Gemini CLI | edits the file | `~/.gemini/settings.json` |
| Zed | prints a snippet | Zed's settings allow comments, so framesmith never edits them: paste the snippet into `~/.config/zed/settings.json` |

Every client gets the same server: `npx -y framesmith`. For Claude Code, `install` also prints the [plugin](#claude-code-plugin) command as an alternative. When framesmith finds an installed browser, it also writes its path as `FRAMESMITH_CHROME_PATH` in the entry, because clients often start servers with a minimal environment.

### It never damages a config file

- It backs the file up first, next to it, as `<file>.framesmith-backup-<date>-<time>`.
- It changes only the `framesmith` entry. Your other servers and settings stay as they were.
- A file that is not strict JSON (comments, trailing commas) is left untouched, with no backup since nothing changed: framesmith prints the snippet to paste instead, and `install` exits `1` because that client is not set up yet.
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

## Claude Code plugin

In Claude Code you can install framesmith as a plugin instead:

```bash
claude plugin install framesmith --marketplace vicmaster/framesmith
```

Or, inside a Claude Code session, `/plugin install framesmith --marketplace vicmaster/framesmith`. The one-step form needs a recent Claude Code; if yours doesn't know `--marketplace`, run `/plugin marketplace add vicmaster/framesmith`, then `/plugin install framesmith@framesmith`.

The plugin runs the same server, pinned to the framesmith release the plugin version ships with (`npx -y framesmith@<version>`), and adds nothing else: no skills, hooks or agents. Anthropic's directory requires the exact version, and a pinned version also starts faster, because npx reuses it from its cache instead of re-installing. Use the plugin or `claude mcp add` (what `npx framesmith install` does), not both: the plugin's tools have different names (`mcp__plugin_framesmith_framesmith__…`), so permission rules written for one don't match the other. Plugins from a third-party marketplace don't update by themselves; turn on auto-update for the framesmith marketplace in `/plugin`, or run `claude plugin update framesmith@framesmith`.

## Check it works

```bash
npx framesmith doctor
```

Checks your Node version, finds the browser, renders a canvas through the server, and lists each client it finds and whether framesmith is set up in it. Run it whenever screenshots fail.

## Update

```bash
npx framesmith update
```

Clients start framesmith with `npx`, which can run a copy it cached earlier. `update` removes framesmith from the npx cache, so each client fetches the latest version on its next start. Restart your clients afterwards. `--dry-run` shows what it would remove.

## Uninstall

```bash
npx framesmith uninstall
```

Removes only the `framesmith` entries, from the clients you pick (`--client`, `--yes` and `--dry-run` work as for `install`). Your canvases stay in `~/.framesmith/`.

## By hand

Any MCP client that runs stdio servers can run framesmith: point it at `npx -y framesmith`. Here is the block for each client. If the file already exists, add the `framesmith` entry inside the servers object that is already there; don't replace the file, or you lose your other servers.

### Claude Code

```bash
claude mcp add --scope user framesmith -- npx -y framesmith
```

### Codex

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.framesmith]
command = "npx"
args = ["-y", "framesmith"]
startup_timeout_sec = 60
```

Keep `startup_timeout_sec` as a safety margin. Codex gives a server 10 seconds to start by default. npx re-installs a package named without an exact version every time it starts it, which takes about 6 seconds for framesmith when we measured, so a normal start fits. The first start on a machine also downloads framesmith, which can take longer than 10 seconds, and without the setting that session would start without framesmith's tools. `npx framesmith install` adds it for you.

### Cursor

Add to `~/.cursor/mcp.json` (or per-project `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "framesmith": {
      "command": "npx",
      "args": ["-y", "framesmith"]
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "framesmith": {
      "command": "npx",
      "args": ["-y", "framesmith"]
    }
  }
}
```

### VS Code

Add to `mcp.json` in your VS Code user folder for every project (`~/Library/Application Support/Code/User/mcp.json` on macOS, `~/.config/Code/User/mcp.json` on Linux, `%APPDATA%\Code\User\mcp.json` on Windows; this is the file `npx framesmith install` edits), or to `.vscode/mcp.json` in one project. VS Code calls the list `servers`, not `mcpServers`:

```json
{
  "servers": {
    "framesmith": {
      "command": "npx",
      "args": ["-y", "framesmith"]
    }
  }
}
```

### Gemini CLI

Add to `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "framesmith": {
      "command": "npx",
      "args": ["-y", "framesmith"]
    }
  }
}
```

### Zed

Add to `~/.config/zed/settings.json`:

```json
{
  "context_servers": {
    "framesmith": {
      "command": "npx",
      "args": ["-y", "framesmith"]
    }
  }
}
```

### Any other MCP-compatible client

framesmith speaks standard stdio MCP. Point your client at `npx -y framesmith` using whatever config shape your client expects.

> **Optional:** a standalone viewer already running on ports 3001 to 3020 is found on its own. Set `FRAMESMITH_VIEWER_URL=http://localhost:<port>` in the MCP server env only to name one on another port, or one from framesmith 2.9.0 or older. See [Running the viewer](VIEWER.md#running-the-viewer).
