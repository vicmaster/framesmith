Proven: 2026-12-27 · macOS 15.3.1, Node 25.6.1, npm 11.9.0, Google Chrome 159.0.8154.113 · journeys 1, 2, 3, 4, 5 of 5

# Verify recipe: framesmith

How to make a fresh copy of this repo runnable and drive its real user journeys with evidence, in
zsh or bash on macOS. Setup sets every per-run value as a shell variable and ends by printing one
`export` line; paste that line first in any other shell and every later block works there.

## Surface

- **Main: MCP server over stdio** (`dist/index.js`, bin `framesmith`). An MCP client launches it,
  does the initialize handshake and calls tools (67 today: `canvas_create`, `batch_design`,
  `screenshot`, ...). It also starts an embedded viewer over HTTP unless a standalone one over the
  same data dir already runs on 3001 to 3020 (`FRAMESMITH_VIEWER_PORT` limits that to one port).
- **CLI**, the same bin with a command word:
  - gates for CI: `verify <canvas> --hash <h>` (0 match, 1 changed, 2 error, no Chrome) and
    `check-drift <canvas> --url <url>` (0 in sync, 1 drifted, 2 error, needs Chrome);
  - `bind [dir]` (0 bound or already bound, 2 error): keeps a repo's canvases in its `.framesmith/`;
  - `share` and `import-feedback`: a review file out, the reviewer's comments back in;
  - `install`, `uninstall`, `update`, `doctor`: set framesmith up in the MCP clients on a machine.
- **Standalone viewer over HTTP** (`dist/viewer-standalone.js [port]`, bin `framesmith-viewer`):
  a gallery at `/`, `GET /api/canvases`, `/canvas/<id>/html`, `/canvas/<id>/json`. Foreground,
  stops on SIGTERM.

What framesmith reaches by default, and how every journey avoids it:

- **`~/.framesmith`** (canvases, `registry.json`, fonts, `providers.json`, a downloaded Chrome):
  `FRAMESMITH_HOME` points into the journey's run dir.
- **Other paths under `~`** (the clients' config files, `~/.codex`, Puppeteer's browser cache):
  `HOME` points into the run dir too, and no `FRAMESMITH_*`, `CODEX_HOME` or `XDG_*` value passes
  through.
- **A repo found by walking up** (a `.framesmith/workspace.json` above the working dir): the
  working dir is the run dir, outside the copy and outside any repo.
- **A viewer already running on 3001 to 3020**: `FRAMESMITH_VIEWER_PORT` is a port picked free.
- **A Chrome download** (about 200 MB when no browser is found): `FRAMESMITH_CHROME_PATH` names one.
- **Google Fonts**: a render may still fetch fonts, into the run dir's `FRAMESMITH_HOME`.

## Setup

Runtime: macOS 15, Node >= 22.12 (run on Node 25.6.1, npm 11.9.0), Google Chrome at the path below
(run on Chrome 159). `npm ci` needs the network and the devDependencies: the build makes `icons/`,
which is not in git, from two of them.
Expected time: about 20 s with a warm npm cache (measured 16 s and 24 s), longer on a cold one.

From the repo root:

```bash
SHA=$(git rev-parse HEAD)   # or the full SHA under test
COPY=$(mktemp -d)
VERIFY_RUNS=$(mktemp -d)
VERIFY_EVIDENCE=$(mktemp -d)
FRAMESMITH_CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
git archive -o "$VERIFY_RUNS/copy.tar" "$SHA" && tar -xf "$VERIFY_RUNS/copy.tar" -C "$COPY" &&
  rm "$VERIFY_RUNS/copy.tar" && cd "$COPY" && npm ci --no-audit --no-fund && npm run build &&
  echo "export SHA='$SHA' COPY='$COPY' VERIFY_RUNS='$VERIFY_RUNS' VERIFY_EVIDENCE='$VERIFY_EVIDENCE' FRAMESMITH_CHROME_PATH='$FRAMESMITH_CHROME_PATH'"
```

Setup worked only if it exits 0 and prints the `export` line; a failed step prints none. Paste that
line, in this shell too: the later blocks read these from the environment.

- `COPY`: the scratch copy.
- `VERIFY_RUNS`: holds the run dir of every journey; removed by Cleanup.
- `VERIFY_EVIDENCE`: outside the copy, survives Cleanup.

## Doctor

Read-only for the copy: checks Node >= 22.12, the built entry points, the MCP SDK client, an
executable Chrome at `FRAMESMITH_CHROME_PATH`, and that `framesmith help` answers and lists the
commands the journeys drive (run against a throwaway `FRAMESMITH_HOME` that must stay empty).
Exit 0 means the copy is worth driving.

```bash
cd "$COPY" && node .banneret/verify/doctor.mjs
```

## Journeys

Every journey is one foreground command. It makes its own run dir (`$VERIFY_RUNS/fsverify-<journey>-*`)
that holds the working dir, `HOME`, `FRAMESMITH_HOME` and `TMPDIR` of everything it starts, picks
free ports at run time, writes its evidence to `$VERIFY_EVIDENCE/<journey>/` (refusing an evidence
dir inside the copy), stops what it started by PID, checks that no process naming its run dir is
left, copies the end state of its `FRAMESMITH_HOME` to `$VERIFY_EVIDENCE/<journey>/home-end-state/`,
and removes the run dir. Exit 0: every check passed. Exit 1: a check failed (each failure is printed
as a `FAIL` line and listed in `result.json`). Exit 2: the journey crashed. Broken twins write to
`$VERIFY_EVIDENCE/twins/` so they never overwrite a passing run's evidence; a twin can also fail checks
that follow from the one its section names.

Different journeys, and a journey and its twin, can run at the same time. Two runs of the same
command cannot: the second replaces the first one's evidence.

The expected times are from all five running side by side.

### 1. MCP: create, draw, screenshot

- **Feature**: the core path. An MCP client launches the built server over stdio, does the
  initialize handshake, lists tools, creates a 400x300 canvas, draws a background, a title and a
  160x80 `#0F766E` block with `batch_design`, and takes a `screenshot`.
- **Command**: `cd "$COPY" && node .banneret/verify/j1-mcp-screenshot.mjs`
- **End state that proves it**: `serverInfo.name` is `framesmith`; the canvas JSON under the run's
  `FRAMESMITH_HOME` holds the drawn nodes; the screenshot is an `image/png` item that decodes to
  800x600 (scale 2) with the `#F5F5F4` background and 51200 px (+-10%) of `#0F766E`; the
  embedded viewer ran on the journey's own port; after the client closes, the server PID is
  gone, its viewer port is closed and no Chrome with a profile in the run dir is left.
- **Evidence**: `$VERIFY_EVIDENCE/j1-mcp-screenshot/` (`screenshot.png`, `responses.json`,
  `server-stderr.log`, `home-end-state/`, `result.json`).
- **Expected run time**: about 5 s.
- **Broken twin**: a wrong Chrome path. Exits 1 on `screenshot returns an image/png content item`
  (the server answers "Failed to launch Chrome for rendering").
  `cd "$COPY" && VERIFY_EVIDENCE="$VERIFY_EVIDENCE/twins" FRAMESMITH_CHROME_PATH=/nonexistent/chrome node .banneret/verify/j1-mcp-screenshot.mjs`

### 2. CLI: verify an approved design

- **Feature**: the approval gate. An MCP client designs a canvas and records its `versionHash`
  with `canvas_version`; the server stops; the CLI `framesmith verify` then checks the recorded
  hash against the stored design, by id (`--json`) and by name, as CI would.
- **Command**: `cd "$COPY" && node .banneret/verify/j2-cli-verify.mjs`
- **End state that proves it**: `verify <id> --hash <h> --json` exits 0 with `matches: true` and
  the same `versionHash`; `verify "<name>" --hash <h>` exits 0 with an `OK` line.
- **Evidence**: `$VERIFY_EVIDENCE/j2-cli-verify/` (`approval.json`, `cli-verify.json`,
  `cli-verify-by-name.txt`, `home-end-state/`, `result.json`).
- **Expected run time**: about 5 s.
- **Broken twin**: a wrong recorded hash. The CLI exits 1 (`STALE`), so the journey exits 1 on
  `framesmith verify exits 0 for the recorded hash`.
  `cd "$COPY" && VERIFY_EVIDENCE="$VERIFY_EVIDENCE/twins" J2_HASH=sha256r:0000000000000000 node .banneret/verify/j2-cli-verify.mjs`

### 3. Standalone viewer over HTTP

- **Feature**: browsing designs. An MCP client designs a canvas and stops; the built
  `framesmith-viewer <port>` starts on a free port over the same `FRAMESMITH_HOME`; an HTTP client
  reads the canvas list, the rendered canvas and the gallery; the viewer is stopped with SIGTERM.
- **Command**: `cd "$COPY" && node .banneret/verify/j3-viewer-http.mjs`
- **End state that proves it**: `GET /api/canvases` is 200 JSON listing the seeded canvas by id
  and name; `GET /canvas/<id>/html` is 200 with the drawn text; `GET /` is 200 HTML naming the
  canvas; the viewer exits on SIGTERM and its port closes.
- **Evidence**: `$VERIFY_EVIDENCE/j3-viewer-http/` (`api-canvases.json`, `canvas.html`, `gallery.html`,
  `viewer.log`, `home-end-state/`, `result.json`).
- **Expected run time**: about 4 s.
- **Broken twin**: the viewer pointed at the wrong data dir (an empty one). Exits 1 on
  `the canvas list has the seeded canvas by id and name` (0 rows).
  `cd "$COPY" && VERIFY_EVIDENCE="$VERIFY_EVIDENCE/twins" J3_VIEWER_HOME=empty node .banneret/verify/j3-viewer-http.mjs`

### 4. CLI: check-drift against a live page

- **Feature**: the drift gate. An MCP client designs a form field (label plus select) and stops;
  the journey serves a page with the same field on a free port; `framesmith check-drift` renders
  both in Chrome and compares them.
- **Command**: `cd "$COPY" && node .banneret/verify/j4-cli-check-drift.mjs`
- **End state that proves it**: `check-drift <id> --url <page> --viewport 800x600 --json` exits 0
  with `inSync: true` and no findings.
- **Evidence**: `$VERIFY_EVIDENCE/j4-cli-check-drift/` (`page.html`, `cli-check-drift.json`,
  `home-end-state/`, `result.json`).
- **Expected run time**: about 9 s.
- **Broken twin**: the page ships radios where the canvas has a select. The CLI exits 1
  (`DRIFTED`, a `control-mismatch` finding), so the journey exits 1 on
  `framesmith check-drift exits 0 against the matching page`.
  `cd "$COPY" && VERIFY_EVIDENCE="$VERIFY_EVIDENCE/twins" J4_PAGE=radios node .banneret/verify/j4-cli-check-drift.mjs`

### 5. CLI: a repo keeps its designs

- **Feature**: designs that travel with the code. `framesmith bind` binds a throwaway git repo from
  one of its subfolders; an MCP client started in the repo draws a canvas in the bound project; a
  second `bind` changes nothing; the repo is committed and cloned, and in the clone, with an empty
  `FRAMESMITH_HOME`, `framesmith verify` finds the design by name.
- **Command**: `cd "$COPY" && node .banneret/verify/j5-cli-bind.mjs`
- **End state that proves it**: `bind --json` names the `.framesmith/` at the git root; the canvas is
  one JSON file in the project's folder there and the global store has no copy; `verify` in the
  clone exits 0 with `matches: true` for the same canvas id and hash.
- **Evidence**: `$VERIFY_EVIDENCE/j5-cli-bind/` (`cli-bind.json`, `clone-framesmith/`,
  `cli-verify-in-clone.json`, `home-end-state/`, `result.json`).
- **Expected run time**: about 6 s.
- **Broken twin**: the canvas file is left out of the commit. `verify` answers "not found" in the
  clone, so the journey exits 1 on `framesmith verify in a fresh clone exits 0 for the recorded hash`.
  `cd "$COPY" && VERIFY_EVIDENCE="$VERIFY_EVIDENCE/twins" J5_COMMIT=workspace-only node .banneret/verify/j5-cli-bind.mjs`

## Cleanup

Removes the scratch copy and this run's `VERIFY_RUNS` (with any run dir a crashed journey left), then
checks that nothing the run started is still running (it only looks; it kills nothing). Exit 0 means
clean. The evidence stays in `$VERIFY_EVIDENCE`.

```bash
cd / && rm -rf "${COPY:?}" "${VERIFY_RUNS:?}" && ! ps -axo pid=,command= | grep -v grep | grep -e "$COPY" -e "$VERIFY_RUNS" && ls "$VERIFY_EVIDENCE"
```

## Not covered

- **A canvas made in a bound repo without a `projectId`**: a known bug, so journey 5 names its
  project. The canvas is written to `.framesmith/unsorted/`, which nothing reads back, and after a
  restart it is missing from `canvas_list` and from the CLI. The file itself stays.
- **`install`, `uninstall`, `update`, `doctor`**: they edit the config of real MCP clients;
  `test/e2e/test-install-cli.ts` drives them with a temp `HOME` and a fake `claude`.
- **`share` and `import-feedback`**: `test/e2e/test-review-round-trip.ts` drives the round trip,
  clicking a comment in Chrome.
- **The viewer in a browser** (live reload, feedback pins, the inspector): needs a driven browser
  page. Journey 3 covers the HTTP surface; `test/e2e/test-viewer-live-mcp.ts` drives the live page
  but writes no evidence.
- **Binding canvases that already exist, and the viewer's mirror of bound repos**: journey 5 binds
  an empty repo; the unit and e2e suites cover the rest.
- **AI critique and pictures** (`canvas_evaluate` mode `llm`, `canvas_revise`, `generate_image`):
  they need an API key or a logged-in CLI. `test/e2e/test-ai-provider.ts` and
  `test/e2e/test-generate-image.ts` use fake CLIs, `test/manual/test-cli-live.ts` the real ones.
- **`canvas_import_url` and `canvas_sync_from_url`**: same Chrome path as journey 4; skipped to
  keep the recipe at five journeys.
- **Linux, and the Chrome download**: the recipe runs on macOS with the installed Chrome. On Linux,
  set `FRAMESMITH_CHROME_PATH` to the local browser.
