Proven: 2026-12-05 · macOS 15.3.1, Node 25.6.1, npm 11.9.0, Google Chrome 158.0.8127.108 · journeys 1 of 4

# Verify recipe: framesmith

How to make a fresh copy of this repo runnable and drive its real user journeys with evidence.
Run every block from one shell (zsh or bash) on macOS, in order. The commands use three shell
variables, set once in Setup: `COPY` (the scratch copy), `EVIDENCE` (outside the copy, survives
Cleanup) and `FRAMESMITH_CHROME_PATH` (the Chrome every render uses).

## Surface

- **Main: MCP server over stdio** (`dist/index.js`, bin `framesmith`). An MCP client launches it,
  does the initialize handshake and calls tools (`canvas_create`, `batch_design`, `screenshot`,
  about 60 more). It also starts an embedded viewer over HTTP unless one is already running on
  3001 to 3020 (or on `FRAMESMITH_VIEWER_PORT`, which limits the probe to that one port).
- **CLI**: `framesmith verify <canvas> --hash <h>` (0 match, 1 changed, 2 error, Chrome-free) and
  `framesmith check-drift <canvas> --url <url>` (0 in sync, 1 drifted, 2 error, needs Chrome).
- **Standalone viewer over HTTP** (`dist/viewer-standalone.js [port]`, bin `framesmith-viewer`):
  a gallery at `/`, `GET /api/canvases`, `/canvas/<id>/html`, `/canvas/<id>/json`. Foreground,
  stops on SIGTERM.
- **Data**: canvases persist as JSON under `FRAMESMITH_HOME` (default `~/.framesmith`, which this
  recipe never touches). A `.framesmith/` dir found by walking up from the working dir binds a
  repo, so every journey runs with its working dir in its own temp dir, outside the copy and
  outside any repo.

## Setup

Runtime: macOS 15, Node >= 22.12 (proven on Node 25.6.1, npm 11.9.0), Google Chrome stable at the
path below (proven on Chrome 158). Network is needed for `npm ci` and for the font cache a render
fills from Google Fonts. `PUPPETEER_SKIP_DOWNLOAD=1` skips Puppeteer's managed Chrome download
(CI does the same, `.github/workflows/ci.yml`); renders use the installed Chrome instead.
Expected time: about 20 s with a warm npm cache (measured 16 s and 18 s), longer on a cold one.

From the repo root:

```bash
SHA=$(git rev-parse HEAD)   # or the full SHA under test
COPY=$(mktemp -d)
EVIDENCE=$(mktemp -d)
export FRAMESMITH_CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
git archive "$SHA" | tar -x -C "$COPY"
cd "$COPY" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --no-audit --no-fund && npm run build
```

## Doctor

Read-only for the copy: checks Node >= 22.12, the built entry points, the MCP SDK client, an
executable Chrome at `FRAMESMITH_CHROME_PATH`, and that `framesmith help` answers (run against a
throwaway `FRAMESMITH_HOME` that must stay empty). Exit 0 means the copy is worth driving.

```bash
cd "$COPY" && node .banneret/verify/doctor.mjs
```

## Journeys

Every journey is one foreground command. It makes its own run dir (`$TMPDIR/fsverify-<journey>-*`)
that is the working dir, `FRAMESMITH_HOME` and `TMPDIR` of everything it starts, picks free ports
at run time, writes its evidence to `$EVIDENCE/<journey>/` (refusing an evidence dir inside the
copy), stops what it started by PID, checks that no process naming its run dir is left, copies
the end state of its `FRAMESMITH_HOME` to `$EVIDENCE/<journey>/home-end-state/`, and removes the
run dir. Exit 0: every check passed. Exit 1: a check failed (each failure is printed as a `FAIL`
line and listed in `result.json`). Exit 2: the journey crashed. Broken twins write to
`$EVIDENCE/twins/` so they never overwrite a passing run's evidence.

### 1. MCP: create, draw, screenshot

- **Feature**: the core path. An MCP client launches the built server over stdio, does the
  initialize handshake, lists tools, creates a 400x300 canvas, draws a background, a title and a
  160x80 `#0F766E` block with `batch_design`, and takes a `screenshot`.
- **Command**: `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE" node .banneret/verify/j1-mcp-screenshot.mjs`
- **End state that proves it**: `serverInfo.name` is `framesmith`; the canvas JSON under the run's
  `FRAMESMITH_HOME` holds the drawn nodes; the screenshot is an `image/png` item that decodes to
  800x600 (scale 2) with the `#F5F5F4` background and 51200 px (+-10%) of `#0F766E`; the
  embedded viewer ran on the journey's own port; after the client closes, the server PID is
  gone, its viewer port is closed and no Chrome with a profile in the run dir is left.
- **Evidence**: `$EVIDENCE/j1-mcp-screenshot/` (`screenshot.png`, `responses.json`,
  `server-stderr.log`, `home-end-state/`, `result.json`).
- **Expected run time**: about 5 s.
- **Broken twin**: a wrong Chrome path. Exits 1 on `screenshot returns an image/png content item`
  (the server answers "Failed to launch Chrome for rendering").
  `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE/twins" FRAMESMITH_CHROME_PATH=/nonexistent/chrome node .banneret/verify/j1-mcp-screenshot.mjs`

### 2. CLI: verify an approved design (unproven)

- **Feature**: the approval gate. An MCP client designs a canvas and records its `versionHash`
  with `canvas_version`; the server stops; the CLI `framesmith verify` then checks the recorded
  hash against the stored design, by id (`--json`) and by name, as CI would.
- **Command**: `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE" node .banneret/verify/j2-cli-verify.mjs`
- **End state that proves it**: `verify <id> --hash <h> --json` exits 0 with `matches: true` and
  the same `versionHash`; `verify "<name>" --hash <h>` exits 0 with an `OK` line.
- **Evidence**: `$EVIDENCE/j2-cli-verify/` (`approval.json`, `cli-verify.json`,
  `cli-verify-by-name.txt`, `home-end-state/`, `result.json`).
- **Expected run time**: about 5 s.
- **Broken twin**: a wrong recorded hash. The CLI exits 1 (`STALE`), so the journey exits 1 on
  `framesmith verify exits 0 for the recorded hash`.
  `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE/twins" J2_HASH=sha256r:0000000000000000 node .banneret/verify/j2-cli-verify.mjs`

### 3. Standalone viewer over HTTP (unproven)

- **Feature**: browsing designs. An MCP client designs a canvas and stops; the built
  `framesmith-viewer <port>` starts on a free port over the same `FRAMESMITH_HOME`; an HTTP client
  reads the canvas list, the rendered canvas and the gallery; the viewer is stopped with SIGTERM.
- **Command**: `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE" node .banneret/verify/j3-viewer-http.mjs`
- **End state that proves it**: `GET /api/canvases` is 200 JSON listing the seeded canvas by id
  and name; `GET /canvas/<id>/html` is 200 with the drawn text; `GET /` is 200 HTML naming the
  canvas; the viewer exits on SIGTERM and its port closes.
- **Evidence**: `$EVIDENCE/j3-viewer-http/` (`api-canvases.json`, `canvas.html`, `gallery.html`,
  `viewer.log`, `home-end-state/`, `result.json`).
- **Expected run time**: about 4 s.
- **Broken twin**: the viewer pointed at the wrong data dir (an empty one). Exits 1 on
  `the canvas list has the seeded canvas by id and name` (0 rows).
  `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE/twins" J3_VIEWER_HOME=empty node .banneret/verify/j3-viewer-http.mjs`

### 4. CLI: check-drift against a live page (unproven)

- **Feature**: the drift gate. An MCP client designs a form field (label plus select) and stops;
  the journey serves a page with the same field on a free port; `framesmith check-drift` renders
  both in Chrome and compares them.
- **Command**: `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE" node .banneret/verify/j4-cli-check-drift.mjs`
- **End state that proves it**: `check-drift <id> --url <page> --viewport 800x600 --json` exits 0
  with `inSync: true` and no findings.
- **Evidence**: `$EVIDENCE/j4-cli-check-drift/` (`page.html`, `cli-check-drift.json`,
  `home-end-state/`, `result.json`).
- **Expected run time**: about 9 s.
- **Broken twin**: the page ships radios where the canvas has a select. The CLI exits 1
  (`DRIFTED`, a `control-mismatch` finding), so the journey exits 1 on
  `framesmith check-drift exits 0 against the matching page`.
  `cd "$COPY" && VERIFY_EVIDENCE="$EVIDENCE/twins" J4_PAGE=radios node .banneret/verify/j4-cli-check-drift.mjs`

## Cleanup

Removes the scratch copy and any run dir a crashed journey left, then checks that nothing the run
started is still running (it only looks; it kills nothing). Exit 0 means clean. The evidence stays
in `$EVIDENCE`.

```bash
cd / && rm -rf "$COPY" && find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'fsverify-*' -exec rm -rf {} + && ! ps -axo pid=,command= | grep -v grep | grep -e "$COPY" -e fsverify- && ls "$EVIDENCE"
```

## Not covered

- **The embedded viewer in a browser** (live reload, feedback pins, the inspector UI): needs a
  driven browser page; journey 3 covers the viewer's HTTP surface, and `test/e2e/test-viewer-live-mcp.ts`
  drives the live page but writes no evidence.
- **Repo binding** (`canvas_bind`, `.framesmith/` as source of truth, the registry mirror in the
  standalone viewer): binding writes into a repo and registers it in `FRAMESMITH_HOME`; a journey
  would need its own throwaway git repo. Covered by the unit and e2e suites, not here.
- **LLM modes** (`canvas_evaluate` mode `llm`, `canvas_revise`, `project_evaluate` mode `llm`):
  they need an API key or a logged-in CLI. `test/e2e/test-ai-provider.ts` drives them over MCP with
  fake CLIs, and `test/manual/test-cli-live.ts` with the real Codex and Claude Code. `generate_image` is the same: `test/e2e/test-generate-image.ts`
  with fakes, the manual test with the real Codex.
- **`canvas_import_url` and `canvas_sync_from_url`**: same Chrome path as journey 4; skipped to
  keep the recipe at four journeys.
- **Linux and Puppeteer's managed Chrome**: the recipe is proven on macOS with the installed
  Chrome; on Linux set `FRAMESMITH_CHROME_PATH` to the local Chrome or drop
  `PUPPETEER_SKIP_DOWNLOAD=1` from Setup.
- **Two copies side by side**: journeys use free ports and their own data dirs, so they can run
  in parallel, but the recipe runs them one at a time and that is all it proves.
