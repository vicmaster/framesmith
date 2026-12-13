# framesmith

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT) [![Release](https://img.shields.io/github/v/release/vicmaster/framesmith)](https://github.com/vicmaster/framesmith/releases) [![MCP](https://img.shields.io/badge/MCP-compatible-1f4838)](https://modelcontextprotocol.io) [![CI](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml/badge.svg)](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml)

An open-source MCP server that turns your AI coding agent into a capable UI designer. It gives the agent a visual canvas, a library of vetted design patterns, and a quality bar it must clear before showing you anything — so you review a real, non-slop design in the browser and agree on it *before* any framework code is written.

**Contents:** [What it does](#what-framesmith-does) · [Capabilities](#capabilities-at-a-glance) · [Viewer](#viewer) · [Installation](#installation) · [Tools](#tools) · [Usage Example](#usage-example) · [Workflow](#workflow) · [Development](#development)

![framesmith viewer — the workspace sidebar on the left (each project with its canvas count, Archive pinned at the bottom) and the Pattern library project on the right: a search field, Web / Mobile / Desktop app tabs with their counts, and the vetted page patterns (auth, bento-grid, catalogue, dashboard, editorial-longform, marquee-hero, onboarding, pricing, settings) as live thumbnails, each with its quality score on the corner, neutral at the bar and amber below it (the dashboard at 95). The header reads "18 canvases · 1 below the bar" beside a green Live status.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-dashboard.png?v=3.3)

> Above: the framesmith viewer, showing the built-in **pattern library**: the vetted page archetypes an agent starts from, each with its live quality score against the bar. Workspaces and projects sit in the sidebar; you browse canvases like design files, search them by name and filter them by type.

### What an agent actually ships

Every screen below was built end-to-end by an agent with framesmith's own vocabulary — one `generate_design_system` call each (a seed color + a personality), stamped patterns, real controls, and every quality gate cleared (score ≥ 95, stress-tested, both themes, and every state the evaluator demands designed):

![A customer-support dashboard built by an agent in framesmith, light theme: sidebar with grouped navigation and an account row, four KPI cards (tickets resolved, first reply, SLA breaches, CSAT) with sparklines and tinted delta pills, a tickets-per-day bar chart with a highlighted day and a floating tooltip, a data-bound tickets-by-channel donut with a center total and legend, an agent-workload table with tinted status chips, and a top-performers panel. Generated from one seed (#2563EB) on the "technical" personality.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-support-dashboard.png?v=2.0)

![An API platform console built by the same toolkit, dark theme: teal design system on the "data-dense" personality with JetBrains Mono figures — request/error-rate/latency KPI cards with sparklines, a requests-per-day bar chart with a highlighted day, a traffic-by-endpoint donut, a deployments table with Live/Rolling/Degraded status chips, and a top-consumers panel.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-api-console.png?v=2.0)

> Same machinery, different seed + personality: a light ops dashboard and a dark API console. Every color pair is AA by construction, every chart is data-bound (edit a value, not an SVG path), and the dark theme is generated — not inverted.

![A specialty-coffee checkout built by an agent in framesmith, light theme: a masthead with the store mark and a secure-checkout note, a form column with Contact, Delivery and Payment sections — real radio, checkbox and input controls, a two-option delivery-speed selector — beside a sticky order summary listing two line items, subtotal, free delivery, a first-order credit, the total, and a Place order button, with a gift-code card beneath. Generated from one seed (#A24B1E) on the "soft" personality and stamped with the commerce genre.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-checkout.png?v=2.1)

> Not every screen is a dashboard. This checkout carries the `commerce` genre — the transactional counterpart to `data` — so the evaluator reads its line prices and total as the design rather than as fabricated data. It still cleared the same bar as the two screens above, including designed **empty-basket** and **loading** states.

![A trail-running app's home screen built by an agent in framesmith, one phone screen shown in light and dark side by side: a status bar, a "Good morning, Fiona" large title with a notifications bell, a This week card reading 42.8 km with a progress bar toward a 55 km goal, a two-by-two grid of Start run, Routes, Plan and Gear buttons, a daily-distance bar chart with Saturday highlighted, the start of a recent-runs list, and a pinned tab bar with a raised centre start-run button above the home indicator.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-mobile.png?v=2.4)

> Not every screen is a web page either. This one is declared `type: "mobile"`, so it is judged as a phone screen: a 44px tap target on every button, row and tab, content clear of the status bar and home indicator, and a minimum body size. It started from the `dashboard` structure, which stamps its phone version on a mobile canvas, and is built from the phone primitives (status bar, nav bar, buttons, list rows, tab bar) with no hand-built device chrome, in 33 nodes. framesmith's test suite rebuilds it on every run.

![An issue tracker built in framesmith as a desktop app, light theme: a sidebar with the Fieldwork mark, Inbox, My issues (active, 12), Reviews and Roadmap, a Projects group with coloured identity dots and counts, and Settings with the signed-in account at the bottom; a My issues list with Filter and New issue buttons, Active / Backlog / Done tabs with counts, and eight issue rows each showing a priority icon, a one-line title, a monospace key and project, a status chip and an assignee avatar, the first row selected; and an issue detail pane with a breadcrumb, the title "Battery reading drifts after OTA update", Details / Activity / Linked tabs, an inspector of property rows (status and priority selects, assignee, labels, a due-date field, a notify toggle), a description, an activity feed and a comment box. Generated from one seed (#15803D) on the "technical" personality.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-desktop-app.png?v=2.5)

> And not every screen is a page you scroll. This one is declared `type: "desktop-app"`, a tool you work in: panes, a current selection, dense 24 / 32 / 40px controls. It is composed from the desktop-app primitives (`nav-item`, `tabs`, `property-row`, `link`, `text-input`, the controls) rather than a stamped pattern, so its rules are the desktop-app ones: every pointer target at least 24px, one current item per navigation region, a visible focus ring and boundary on every control, in both themes. Its error, empty-list and loading states are designed too. `scripts/build-desktop-gallery.ts` rebuilds it and refuses to write the image unless all four states clear the gates.

![A landing page built by an agent in framesmith for Pausa, a fictional pair of headphones, shown in two columns on near-black. Left: an opening of three panels (the line "Meet Pausa. Headphones with one button.", a close-up of a black ear cup with one vermilion button, and a phone running the Pausa app against vermilion felt), the headphones lying on black glass, a line chart of train noise dropping from about 80 to 40 dB when the button is pushed, and a person standing still on a blurred platform. Right: a finger on the button, a battery bar chart, the knitted cushion, every part of the headphones floating apart beside "Six screws. No glue.", and an order panel with two colours, a price and a button.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-landing.jpg?v=1)

> And a landing page has to sell something. Pausa does not exist: the headphones, the copy and the figures are invented, and all eight pictures were made with [`generate_image`](#generate_image) by Codex on an ordinary plan, with no API key. The same product comes back in every shot, and the pictures add up to about 600 KB. Everything that is not a photo is live: the phone app and its switches, both charts and the order form, which has a designed error state. The design system started from one seed (#FF4B1F) and was then taken to black by hand. The page was designed in one AI client and judged by another, through the [vision critique](#choosing-who-does-the-critique). It is checked in under [`.framesmith/showcase/`](.framesmith/showcase), pictures included, and `scripts/build-landing-gallery.ts` rebuilds this image only if the page and its error state clear the gates.

![The first screen of three landing pages for framesmith, side by side, each built by an agent in framesmith from the same brief around a different design direction. Left: a blueprint-blue drafting sheet, the headline "Design the screen. Approve it. Then write the code." beside an empty-state screen annotated with yellow dimension lines and spacing callouts, and the install command in a title block. Middle: a cool grey press proof, the headline "Approve the design before your agent writes the code." beside a notifications screen framed by crop marks and registration targets, with a stamp reading READY, approved for build. Right: a paint-chip strip, the headline "Stop shipping UI that looks AI-generated." over ten teal swatch cards fanning from Seed 50 to Seed 900.](docs/framesmith-directions.jpg?v=1)

> One brief, three directions. Three agents got the same brief, a landing page for framesmith itself, and each rolled a design direction before drawing anything: [`design_direction`](#design_direction) picked a drafting sheet, a printer's press proof and a paint-chip strip by seed. Asked for landing pages with no design tool, the same model landed on cream paper and a serif headline in six of eight runs across three briefs. Each page passed its review against its direction with evidence that framesmith checked on the rendered page. Two needed a second unattended pass to get there: the paint-chip page after its first review found the idea only in its hero, and the press proof after a stress test found long text breaking its layout.

```
MCP Client → stdio → framesmith server
                        ↓
              Scene Graph (in-memory JSON tree)
                        ↓
              HTML/CSS Renderer (inline styles)
                        ↓
              Puppeteer (headless Chromium → PNG)
```

## What framesmith does

Left to itself, an AI agent tends to produce UI that *looks* AI-generated — generic spacing, no icons, a purple gradient by default, placeholder text that reads like placeholder text. framesmith closes that gap by moving design **before** code and holding it to a bar:

1. **Start from taste, not a blank canvas.** The agent stamps one of **11 vetted page patterns** (dashboard, auth, pricing, settings, onboarding, and more), or on a phone canvas one of **6 mobile realisations** built from the mobile primitives, or on an application canvas one of **6 desktop-app realisations** built from the desktop-app primitives — each regression-tested to score **> 95 with zero cliché tells** under the neutral default theme and all four presets (a mobile realisation takes the presets' colours over a phone type scale, is also held to every personality's generated phone system, and raises no mobile-ruleset finding), and every structure (page and component alike) built entirely from type-role tokens so it re-voices under a generated design system instead of injecting stray pixel sizes, and hardened to survive hostile-length content (`canvas_stress` CLEAN) — then adapts it. A blank canvas is where slop comes from; a pattern is a non-slop starting point. *(`list_structures` / `apply_structure`)* Every project starts earlier: the agent writes several concepts from the product's world, framesmith picks one by seed, and the design system and a review follow it, so a landing page, an app screen or a dashboard doesn't land in the generic look a model reaches for.
2. **Use the whole toolkit — like a real UI does.** Real icons (Lucide + Material Symbols), fonts resolved by name, real input controls (`toggle` / `checkbox` / `radio` / `select`), data-driven charts (line/bar/donut/sparkline, multi-series, bar emphasis), reusable components, and layered design tokens — never faked with Unicode glyphs, stray ellipses, or hand-drawn SVG paths standing in for a chart.
3. **Evaluate, then self-correct.** `canvas_evaluate` scores the design across five craft categories plus a **cliché-tell** detector, a **state-coverage** check (a data screen without designed empty/loading states isn't done), and a **usability** layer (hit-target floor, label association, honest action copy), and returns a **`READY` / `NOT READY` directive**; it also checks the build against its project's `design_direction`. The agent resolves every warning and tell and only presents once it's `READY` — polishing to the bar is the agent's job, not yours.
4. **Review in the browser, own the output.** You browse canvases like design files, with a live **quality inspector** and **design-system panel**. Designs persist as **open JSON checked into your repo** — no proprietary format, no lock-in — and can be re-imported from shipped HTML to keep the design honest.

## Capabilities at a glance

| Area | What you get |
|------|--------------|
| **Rendering** | Scene graph → HTML/CSS → Puppeteer PNG · responsive breakpoints · real CSS grid (`layout: "grid"` + spans) for bento/editorial compositions · gradients, shadows, blur, glassmorphism · SVG paths · animations · data-driven charts (line/bar/donut/sparkline, multi-series, bar emphasis + in-SVG gradients) |
| **Pattern library** | 11 vetted page archetypes + 6 mobile realisations + 6 desktop-app realisations + 16 component scaffolds, all scoring > 95 with zero cliché tells, typography built from type-role tokens (not literal pixel sizes), and stress-hardened to survive hostile-length content; taxonomy axes + a diversification signal so successive screens vary |
| **Quality & taste** | `canvas_evaluate` (8 categories incl. cliché tells, state coverage + usability floors) with a `READY`/`NOT READY` directive · `canvas_autofix` (mechanical fixes) · optional vision-model rubric critique + `canvas_revise`, on an API key or the Codex / Claude Code plan you already have · `generate_image` fills image slots to suit the design · `canvas_add_variant` clones a screen into a linked empty/loading/error state · `canvas_stress` content-perturbation testing (long text, i18n, big numbers, empty/many rows) · `project_evaluate` rolls up a project's screens for cross-screen consistency (radius/accent drift, token adoption, hand-copied chrome, state coverage) plus an optional multi-screen flow critique — advisory, never a gate · on every project, direction before build: `design_direction` + the `default-look` / `no-direction` tells + a direction review that gates `READY` |
| **Design systems** | `generate_design_system`: one seed + one personality (`technical` / `editorial` / `soft` / `data-dense`) (or the project's `design_direction`) → the complete design language — colors, curated font pairing, typography roles, radius/density stances, `$elevation` depth tokens (dark-aware), `$motion` defaults · layered `$token`s (workspace ▸ project ▸ canvas) · style presets · `DESIGN.md` import · `generate_scale` derives a modular type + spacing scale from a named ratio (optional fluid `clamp()` sizes) · `generate_color_system` turns one seed color into OKLCH ramps + AA-checked semantic tokens, a categorical chart palette, and a tint layer for chips/tiles/badges, dark theme included · dual-theme rendering + evaluation (`theme: "dark"` on screenshot/export, both-theme contrast in `canvas_evaluate` with APCA advisory) · token-detachment lint re-attaches literals that drift from a token |
| **Primitives** | Lucide + Material Symbols icons · Google Fonts by name · real form controls · components with instance overrides — `create_component` promotes existing work, `copy_nodes` carries subtrees (and their component defs) across canvases |
| **Import from code** | `canvas_import_html` / `canvas_import_url` — token-mapped, structure-reconstructed · `canvas_sync_from_url` pixel drift · `canvas_check_drift` structural drift · `framesmith verify` / `check-drift` CLI for CI/pre-commit gates, no MCP client needed |
| **Viewer** | Browser gallery (score chips against the bar, search, type tabs) + detail view · archive with restore · phone canvases in a device frame with a safe-area overlay · quality inspector (score, issues, click-to-highlight) · design-system token panel · point-and-tell feedback (Comment popover + Feedback tab) |
| **Open by design** | MIT · plain HTML/CSS · open JSON you own in your repo · content-hash versioning (`canvas_version`) so approvals reference an exact design, not just a name · works with any MCP-compatible client |

## Viewer

Run `npx -p framesmith framesmith-viewer` to start the standalone browser viewer (it takes the first free port from 3001 up; pass a port to pin one). Open a web canvas to review it at multiple breakpoints and compare them side-by-side (a canvas declared `desktop-app` offers the narrower windows of its profile instead, 1024 and 1280 under a 1440 artboard); open any canvas to leave comments, or use its **More** menu to view its JSON, copy its ID, and archive or delete it. Archived canvases leave the gallery for the **Archive** page: a tree grouped by project, where the selected canvas shows its preview, project, archived date, score and size, and you restore it to its project or delete it for good (a dialog asks first). The preview opens fitted to the pane's width, with zoom (50 / 75 / 100 / 150 / 200%) and Fit buttons; a moon button, **Preview in dark**, shows the dark theme when the design system has one. Cards keep each artboard's proportions (between a phone held upright and 2:1; a longer page shows its top), so phone screens are portrait cards. A canvas declared `mobile` opens at 1:1 in a device frame instead of the breakpoint tabs and zoom, with a **Show safe area** tool button that shades the status-bar and home-indicator insets (47 and 34 on the default `iphone-390`). The overlay is viewer-only: it never changes a screenshot.

![framesmith canvas detail view — the dashboard pattern fitted in the preview (sidebar navigation, three KPI cards, a line chart with an area fill beside a recent-activity feed) with the Quality inspector on the right: 95 / 100 with a "Below the bar" chip, a reason line ("Coverage holds it back: …"), the categories lowest first with Coverage at 30, and the grouped issues, each with a "Show n nodes" link. The toolbar shows the back link to Pattern library, the Mobile / Tablet / Desktop / Compare tabs, a Comment button, the More menu and a Live status.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-canvas.png?v=3.3)

> Above: a canvas in the detail view with the **Quality inspector** on the right — the same `canvas_evaluate` score the agent sees, with the categories lowest first and the grouped issue list; the tabs along the top switch to the **Design system** and **Feedback** panels. The toolbar carries the project back link, the canvas's designed states as a nav, breakpoint tabs with Compare, a **Comment** button with the open-comment count for point-and-tell feedback, a **More** menu (View JSON, Copy canvas ID, Archive or Restore, Delete canvas) and a Live / Offline status; zoom, Fit and Preview in dark sit in the preview tools.

**Quality panel.** The canvas detail view shows a read-only **Quality** tab on the right: the heuristic `canvas_evaluate` score as "NN / 100" with an **At the bar** (96 and above) or **Below the bar** (95 or below) chip, a reason line ("Coverage holds it back: …", or "Every category is at 100."), the structure, genre and preset the canvas was built from, the vision critique when one exists, the categories lowest first, and the issues grouped as `canvas_evaluate` groups them for agents ("N findings in M groups", errors first). Each row reads `Category · kind`, where the kind is the cliché tell, **auto-fixable** when `canvas_autofix` can resolve it, or the severity; the suggestion is the row's tooltip, and **Show n nodes** outlines its nodes in the live preview. Every gallery card also shows a score chip on its thumbnail: neutral at 96 and above, amber at 95 or below (the quality bar), so canvases under the bar stand out at a glance. The project header sums it up as "N canvases · M below the bar". The score matches what your agent sees over MCP (same fast-mode evaluation, relaxed by the canvas's stored genre and applied preset) — it's computed for display only and never written back.

![framesmith point-and-tell feedback — the auth pattern in the detail view with its Continue button outlined, and the Feedback tab on the right listing two open comments, the selected one pinned to that button ("Say what happens next: \"Sign in\" instead of \"Continue\"."), each with Resolve and Delete, and below them a resolved comment with the agent's reply.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-feedback.png?v=3.3)

> Above: **point-and-tell**: a comment pinned to the Continue button is selected in the Feedback tab, so the preview outlines its element; the tab tracks open comments and shows the agent's reply on a resolved one.

**Feedback panel.** Point-and-tell: press **Comment** in the toolbar and a popover opens under it. Click an element in the preview to pin the note to it (chips re-scope the anchor from the exact element up to its card, section, or the whole page); without a click the note is about the whole page. The **Feedback** tab lists open comments (its count, and the Comment button's, is the open count) with click-to-highlight, lets you resolve or delete them (deleting asks first), and shows the agent's resolution note as a reply once it has addressed the item. The list and the counts refresh on their own: a comment the agent resolves with `resolve_feedback` moves to Resolved while you watch. Comments persist on the canvas itself (`metadata.feedback` — git-diffable in bound repos) and the agent reads them over MCP via `get_feedback`; open feedback blocks the agent from presenting, same as open quality issues.

**Design-system panel.** A second inspector tab shows the canvas's effective design tokens — color swatches, type scale, spacing, and radius — resolved through the full workspace ▸ project ▸ canvas inheritance chain. Each section notes its dominant source layer, and any token resolving from a *different* layer is tagged (`canvas` / `project` / `workspace`) so you can see at a glance what a given canvas customized versus inherited.

Designs are authored through MCP tool calls from your AI assistant — in the viewer you review, comment, and manage lifecycle; you don't edit nodes. Unbound canvases persist to `~/.framesmith/canvases/` (canvases in a [bound repo](#canvas_bind) live in its `.framesmith/` instead) so the viewer keeps showing them across sessions.

## Installation

No clone or build needed (requires Node 22.12+). One command sets up every MCP client on your machine:

```bash
npx framesmith install
```

It finds Claude Code, Codex, Cursor, Windsurf, VS Code, Claude Desktop, Gemini CLI and Zed (Zed gets a snippet to paste, never an edit), asks which to set up, adds `npx -y framesmith` to each (backing up any config file it edits), and finishes by rendering a canvas, so you know it works. `npx framesmith doctor` runs that check again, `npx framesmith update` makes your clients fetch the latest version, and `npx framesmith uninstall` removes it. Details, flags and what it writes where: [docs/INSTALL.md](docs/INSTALL.md).

To set it up by hand instead, use your client's block below.

Screenshots need a browser. framesmith uses the Chrome, Chromium or Edge you already have, so installing it downloads none. On a machine with no browser, the first render downloads Chrome once (about 200 MB) into `~/.framesmith/browsers/`.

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
```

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

### VS Code + MCP extension

Add to `.vscode/mcp.json` (project-scoped) or your global MCP settings:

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

> **Optional:** set `FRAMESMITH_VIEWER_URL=http://localhost:3001` in the MCP server env to pin it to a long-lived standalone viewer process — see [Running the viewer](#running-the-viewer).

### Build from source (for development)

```bash
git clone https://github.com/vicmaster/framesmith.git
cd framesmith
npm install
npm run build
# then point your client at: node /path/to/framesmith/dist/index.js
```

## Tools

### `init`

One-call onboarding — **the recommended first call each session**, and safe to run repeatedly (idempotent). Binds the current repo if it isn't already (canvases become checked-in JSON under `.framesmith/`), ensures the convention projects exist, and returns the live state you need to start working.

| Param | Type | Description |
|-------|------|-------------|
| `dir` | string? | Directory to bind / detect. Defaults to the nearest git repo root above the server working directory. |
| `workspaceName` | string? | Name for the workspace when binding fresh. Defaults to the repo folder name. |
| `projects` | string[]? | Projects to ensure exist (default: `["Foundations", "UI"]`). Existing projects are never removed, so it's safe for adding feature/area projects like `Onboarding`. |

Returns the bound workspace + project IDs (binding **re-keys** workspace and project IDs to `repo-*` — use the ones `init` returns; canvas IDs are kept), the on-disk layout, the workspace-layer token count, a workflow cheatsheet, the current gotchas, the `framesmith://guidelines` URI, and the viewer URL. If any canvas in the workspace has open point-and-tell comments, the result also carries `openFeedback: { total, note }` — a nudge to run `get_feedback` before doing anything else. It does **not** seed design tokens — set those at the workspace layer with `workspace_set_design_system`. The default `Foundations` project is just a canvas that visualizes the workspace tokens (which is where the design system actually lives).

### `canvas_create`

Create a new canvas. If `projectId` is omitted, it lands in the built-in `Untitled` project of the `Personal` workspace.

| Param | Type | Description |
|-------|------|-------------|
| `name` | string? | Canvas name |
| `projectId` | string? | Target project. Defaults to the built-in Untitled project. See `project_list`. |
| `width` | number? | Artboard width in px, a positive integer (default 1440, or the device or window width for `type: "mobile"` / `"desktop-app"`). |
| `height` | number? | Artboard height in px, a positive integer (default 900, or the device or window height for `type: "mobile"` / `"desktop-app"`). Each dimension defaults on its own. |
| `type` | `"web"` \| `"mobile"` \| `"desktop-app"`? | What medium the canvas is on. `"desktop-app"` declares an application screen, a tool you work in (an editor, an admin console, a file browser) in a browser tab or a native window: the artboard defaults to the window (1440×900), and it runs the desktop-app ruleset; a page you read and scroll stays `"web"`. `"mobile"` declares a phone app screen: the artboard defaults to the device size and the root gets the device's safe-area insets as `safeArea: { top, bottom }`, which the renderer adds to the root's top and bottom padding. Omitted, the canvas is undeclared and judged as web. On a mobile canvas `apply_structure` stamps the mobile realisations (`dashboard`, `settings`, `auth`, `onboarding`, `feed`, `detail`). |
| `device` | string? | The type's profile: a phone for `type: "mobile"` (default `"iphone-390"`, the only one today: 390×844, insets 47 top and 34 bottom) or a window for `type: "desktop-app"` (default `"window-1440"`: 1440×900, no insets). Passing it without a type, with `"web"`, or naming a profile from the other type's table, is an error. An explicit `width`/`height` overrides the profile's size for that side; the insets stay the profile's. |

The response also carries the artboard `width`/`height`, `type`, `typeSource` (`"declared"` or `"default"`), `device` and `safeArea` for a mobile canvas, and a `diversification` signal for the target project: the recently-built structures (newest first) and a hint to differ on at least one taxonomy axis, so successive canvases don't converge on the same layout. It's advisory — never blocking.

### `canvas_list`

List canvases. Excludes archived canvases by default. A row carrying `openFeedback: n` has open point-and-tell comments waiting — read them with `get_feedback` before working on that canvas. A listing also loads canvas files added on disk since the server started (a git pull, another session).

| Param | Type | Description |
|-------|------|-------------|
| `projectId` | string? | Scope to one project |
| `includeArchived` | bool? | Include archived canvases (default false) |

Returns `[{ id, name, createdAt, lastModified, versionHash, projectId, archived, openFeedback?, variant?, variants? }]` — `openFeedback` (a count) is present only when > 0; `versionHash` is the design-content hash `canvas_version` checks approvals against. `variant: { of, state }` is present on a state-variant row; `variants: [{ state, canvasId }]` rolls the designed states onto a base row (see `canvas_add_variant`).

### `canvas_add_variant`

Clone a screen into a linked **state variant** — the empty / loading / error version of a canvas, as its own sibling canvas. The clone gets re-keyed node IDs, the same project, copied tokens/components/fonts, and carries the provenance/genre stamp (feedback and critique stay behind); it's named `<base> · <state>` and linked via `metadata.variant = { of, state }`. When the project has a `design_direction`, the variant inherits its base's direction review (an empty state cannot show a signature drawn from data): review the base, not the variant. A variant whose base is gone (or now sits in another project) stands alone and is reviewed like any canvas. The direction tells and the face check still run on the variant.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | The base canvas (a variant id also works — it resolves to the root base; variants never nest) |
| `state` | string | The state this variant designs — `empty` / `loading` / `error` for data states, `menu-open` / `comment-open` / `confirm-delete` / `toast` for overlay states; free string accepted |

Returns `{ canvasId, name, state, of, idMap }` — `idMap` maps every base node id to its clone, so follow-up edits target the right nodes immediately. One canvas per state per base (a duplicate state errors). The viewer's project page shows a screen and its variants as one card, with the designed-state count in the card's meta line ("… · 3 states"); the detail page lists the states as a nav of links in the toolbar; `canvas_list` rolls designed states onto the base row.

### `canvas_move` / `canvas_archive` / `canvas_unarchive` / `canvas_delete`

Canvas lifecycle. `canvas_move` reassigns a canvas to a different project. `canvas_archive` sets a soft-delete flag (canvas stays on disk, hidden from default `canvas_list`); `canvas_unarchive` clears it. `canvas_delete` removes the canvas and its file permanently — irreversible.

### `viewer_url`

Get the URL of the live viewer plus per-canvas URLs. Share these with the user so they can open the design in their browser. No params.

```json
{
  "url": "http://localhost:3001",
  "gallery": "http://localhost:3001",
  "canvases": [
    { "name": "Login", "viewer": "http://localhost:3001/canvas/abc123" }
  ]
}
```

`canvas_create` already returns the per-canvas viewer URL in its response; reach for `viewer_url` when you want the gallery URL or to enumerate every existing canvas's URL in one call.

### `workspace_create` / `workspace_list` / `workspace_rename` / `workspace_delete`

Top-level container CRUD. The built-in `Personal` workspace cannot be deleted, and `workspace_delete` refuses if the workspace still contains projects (move or delete them first).

### `project_create` / `project_list` / `project_rename` / `project_delete`

Mid-level container CRUD inside a workspace. The built-in `Untitled` project cannot be deleted. `project_delete` refuses if the project still contains any canvases (archived ones still count — move or delete them first).

### `canvas_bind`

Bind a workspace to the current project directory so its canvases live **in the repo** as open JSON — a `.framesmith/` directory checked in alongside the code, instead of the global `~/.framesmith` store. Run it once per repo.

| Param | Type | Description |
|-------|------|-------------|
| `workspaceId` | string? | Workspace whose projects + canvases migrate into the repo. Defaults to the built-in Personal workspace. |
| `dir` | string? | Directory to bind. Defaults to the nearest git repo root above the server's working directory. |

It creates `.framesmith/workspace.json` (the binding plus the design system, so a fresh clone resolves tokens identically) and one subdirectory per project holding one slug-named file per canvas:

```
.framesmith/
  workspace.json     # workspace + projects[] + design system
  design-system/
    design-tokens.json
  ui/
    bloom-landing.json
    login-form.json
```

It migrates the workspace's projects + canvases in and makes the repo the source of truth for the rest of the session. A canvas is either repo-bound or global, never both. The files stay editable outside the server: after a `git pull`, a branch switch or a hand edit, every tool reloads a canvas whose file changed (or drops one whose file is gone) before it reads or writes it, so a screenshot shows the pulled design and an edit builds on it. While a canvas file can't be parsed (a merge conflict), tools treat it as not found instead of using an old copy, and pick it up again once it parses. A canvas file added on disk after the server started (a teammate's new screen, a project a pull brought in) shows up in the next listing, or as soon as a tool asks for its id.

**Binding re-keys the workspace and project IDs.** Both become `repo-*` IDs (`repo-ws-…`, `repo-proj-…`), and the old ones stop resolving. Canvas IDs are kept, and each canvas's `projectId` is updated to its new project. The result carries the mapping, so you can retarget without re-listing:

```json
{ "bound": true, "repoRoot": "…", "canvasDir": "…/.framesmith", "workspace": "Acme",
  "projectsMigrated": 2, "canvasesMigrated": 3,
  "idMap": { "workspace": { "a1B2c3D4e5": "repo-ws-Xy7…" },
             "projects":  { "Qr5Tu7Vw9x": "repo-proj-K3m…" } } }
```

Starting fresh? Prefer [`init`](#init): it binds and returns the whole project list with live IDs. Afterwards the server auto-detects `.framesmith/` on startup (walking up from its working directory). **Commit `.framesmith/`** so designs travel with the code and diff cleanly in review.

The bind also records the repo in `~/.framesmith/registry.json`, so the standalone viewer shows bound repos alongside your global workspaces in one gallery (it rebuilds that read-only mirror on launch and whenever the registry changes).

The bound projects' design directions (`design_direction`) move from the global `directions.json` into `.framesmith/directions.json`, re-keyed with the new project ids. The result's `directions` (`{ moved, problem? }`) appears when any moved, or when the global file could not be read and they stayed behind.

### `batch_design`

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to edit. |
| `operations` | string | The op script described below. |

Execute operations on the scene graph. Write one op per line. An op may span several lines while its `(`, `{` or `[` brackets are still open, which is how the chart examples below are written. A line starting with `#` between ops is a comment (inside an open bracket use `//` instead), and `//` comments out the rest of a line. Neither marker counts inside a quoted string, so `"#RRGGBB"` fills and `https://` URLs are safe:

```
# Insert a frame into the document root
header=I("document", { type: "frame", layout: "horizontal", fill: "#1a1a2e", padding: 24, gap: 16, width: 1440, height: 80 })

# Insert text into the header
I(header, { type: "text", content: "My App", fontSize: 24, fontWeight: 700, color: "#ffffff" })

# Update a node
U("nodeId", { fill: "#e94560" })

# Delete a node
D("nodeId")

# Copy a node to a new parent
copy=C("sourceId", "parentId", { fill: "#0f3460" })

# Move a node (the third argument is its index among the new parent's children)
M("nodeId", "newParentId", 0)

# Replace a node entirely
R("nodeId", { type: "text", content: "Replaced" })
```

An inserted or replacing node may carry its subtree as inline `children`; every nested node gets an id (one without a `type` becomes a frame), so `find_nodes`, `U` and `D` reach it. `I` and `R` always assign fresh ids; `U` with `children` keeps the ids already there. A `\n` in a text node's `content` is a line break.

**Returns** `{ ok, nodeIds, results }`. `nodeIds` maps each bound variable to the node ID it created — e.g. `{ "header": "n_a1b2" }` — so you can target those nodes in later calls (bindings only live within a single call). `results` lists each op's outcome in order; an op that succeeded but will not fully take effect carries a `warning` (a `shadow` beside an active `shadows`, a chart `highlight` entry outside the series data). If the call wrote a `fontFamily` nothing can serve yet (not cached, registered, or system/generic), a `Font warnings` content item names it — a cache-only check with no network call, so it's a heads-up, not exhaustive.

**Node types:** `frame`, `text`, `rectangle`, `ellipse`, `image` (`src`, `objectFit`; a `cornerRadius` clips the picture), `icon`, `path`, `component`, `instance`, `toggle`, `checkbox`, `radio`, `select`, `chart`, `skeleton` (loading-placeholder block — token-derived neutral fill; pulses subtly in the live viewer, always static in screenshots/exports so diffs stay deterministic; `pulse: false` opts a block out), the mobile primitives `status-bar`, `home-indicator`, `nav-bar`, `tab-bar`, `button`, `list-row`, `sheet` (see [Mobile primitives](#mobile-primitives)), and the desktop-app primitives `link`, `text-input`, `nav-item`, `tabs`, `tree-row`, `menu-row`, `property-row`, `divider` (see [Desktop-app primitives](#desktop-app-primitives)), and the overlays `tooltip`, `popover`, `menu`, `modal`, `toast`, `drawer` (see [Overlays](#overlays))

**Properties:** `fill`, `gradient`, `stroke`, `strokeWidth`, `strokeStyle`, `borderTop`, `borderRight`, `borderBottom`, `borderLeft`, `cornerRadius`, `width`, `height`, `minWidth`, `minHeight`, `maxWidth`, `layout` (`"horizontal"` | `"vertical"` | `"grid"`), `gap`, `rowGap`, `gridColumns`, `gridColumn`, `gridRow`, `padding`, `alignItems`, `justifyContent`, `fontSize`, `fontFamily`, `fontWeight`, `color`, `content`, `textAlign`, `lineHeight`, `letterSpacing` (px), `textDecoration`, `textTransform`, `textOverflow` (`"ellipsis"` — designed single-line truncation; `canvas_stress` reports clips behind it as info), `tabularNums`, `fontVariationSettings`, `src`, `objectFit`, `opacity`, `shadow` (CSS string, or `"$elevation.<name>"` referencing an elevation token), `shadows`, `blur`, `backdropBlur`, `backdropFilter`, `overflow`, `wrap`, `position` (`"absolute"` | `"relative"` | `"fixed"` | `"sticky"`), `x`, `y`, `bottom`, `right`, `icon`, `iconSize`, `iconColor`, `iconStyle`, `checked`, `disabled`, `value`, `d`, `viewBox`, `strokeLinecap`, `strokeLinejoin`, `strokeDasharray`, `animation`, `transition` (object, or `"$motion.<name>"` referencing a motion token), `kind`, `series`, `segments`, `innerRatio`, `centerValue`, `centerLabel`, `sparkKind`, `xDomain`, `yDomain`, `curve`, `gridlines`, `xLabels`, `yLabels`, `componentId`, `overrides`, `safeArea` (`{ top, bottom }`, document root only — insets the renderer adds to the root's top and bottom padding; `canvas_create` with `type: "mobile"` writes the device's), `name` (a readable label — `find_nodes` and component overrides match on it), `pulse` (skeleton only), `responsive` (`"stack"` | `"wrap"`)

Chart `series` entries take their own keys: `data`, `stroke`, `strokeWidth`, `strokeDasharray`, `area`, `points`, `highlight`, `barGradient`.

Use `textTransform: "uppercase"` for uppercase labels (don't bake casing into `content`), `letterSpacing` for tracking, and `fontVariationSettings` (e.g. `'"wght" 650'`) for variable-font axes.

`minHeight` is the vertical analog of `minWidth`: a floor, not a cap. Prefer it over a fixed `height` on any node whose content can grow (a card, a table row) — it holds the design's rest-state rhythm while still letting the box expand under hostile-length content instead of clipping. See [Width strategies](docs/GUIDELINES.md#width-strategies) for the same idea applied on the horizontal axis.

Charts are data-driven — the `chart` node does the value→coordinate math:

```
I(panel, { type: "chart", kind: "line", width: 600, height: 220, curve: "smooth", gridlines: 4,
  series: [
    { data: [210, 450, 648, 903, 1133, 1338, 1518], stroke: "$accent", strokeWidth: 2.5, area: true },   // actual
    { data: [225, 450, 675, 900, 1125, 1350, 1575, 1800, 2025, 2250, 2475, 2700], stroke: "$border", strokeDasharray: "6 4" }  // target
  ],
  xLabels: ["Jan", "", "", "", "", "", "", "", "", "", "", "Dec"] })
```

The dashboard kinds: a **donut** is data-bound segments plus a center figure — the legend stays your composition:

```
I(panel, { type: "chart", kind: "donut", width: 176, height: 176, centerValue: "1,204", centerLabel: "forms",
  color: "$text-primary", secondaryColor: "$text-secondary", // the figure, its label
  segments: [
    { value: 385, color: "$chart-1", label: "North" },
    { value: 289, color: "$chart-2", label: "Highlands" },
    { value: 217, color: "$chart-3", label: "River delta" }
  ] })
```

A **bar chart with a selected day** is `highlight: [11]` (or `highlight: 11`; `null` clears it) on the series (selected bar solid, the rest muted; `barGradient: true` fades the muted bars inside the SVG, invisible to the gradient-overuse tell). An entry that isn't an index within the series `data` emphasizes nothing, and the `batch_design` op result warns about it. A **sparkline** is `kind: "sparkline"` — axis-free, latest point emphasized by default, sized for a KPI card corner. `segments[].color` and series `stroke` both take `$chart-1`…`$chart-6` refs.

Multi-series in one node; x positions are data indexes (a shorter series stops early against a longer one — booked months vs a full-year target); `xDomain`/`yDomain` default from the data (bars floor at 0); `kind: "bar"` renders grouped bars from the same series model. Dash the projected series, solid the actuals. Editing one value is a one-prop edit — never hand-compute path `d` strings for a chart.

Borders: `stroke` + `strokeWidth` draw all four sides (`strokeStyle: "dashed" | "dotted"` for forecast/placeholder outlines); per-side borders take an object — `borderTop: { width: 1, color: "$border", style? }` for table row rules, `borderLeft: { width: 3, color: "$primary" }` for accent edges. Paths dash via `strokeDasharray: "6 4"` (or `[6, 4]`).

Grid: `layout: "grid"` + `gridColumns` (a count → equal columns; an array of fr weights / CSS lengths like `[2, 1, "240px"]`; or a raw template string) gives real CSS grid for bento/editorial compositions that flex can only approximate. Children place with `gridColumn` / `gridRow` — a number means "span N", strings accept `"span 2"` or `"1 / 3"`. `gap` covers both axes, `rowGap` overrides the row axis; `responsive: "stack"` collapses the grid to one column on mobile with spans reset. Tracks render as `minmax(0, Nfr)` so long content can't blow a column past its share. Values outside the supported forms never reach the DOM. A `gridColumns` that isn't a count, an array of numbers / CSS lengths (`px`, `fr`, `%`, `em`, `rem`, `auto`, `min-content`, `max-content`, `minmax(…)`) or a plain template string falls back to equal columns. A `gridColumn` / `gridRow` that isn't a number, `"span N"` or `"A / B"` is dropped.

#### Mobile primitives

Phone screens are built from seven primitives that carry their own sizes, 44px hit areas and token colours (`$accent`, `$border`, `$bg-surface`, `$text-primary`, `$text-secondary`, `$danger`; neutral fallbacks unthemed). Labels truncate to one line with an ellipsis.

| Type | Key props | What it is |
|---|---|---|
| `status-bar` | `time`, `appearance` | Device chrome pinned to the top, as tall as the root's `safeArea.top` (47 without one) |
| `home-indicator` | `appearance` | The home pill pinned to the bottom, as tall as `safeArea.bottom` (34) |
| `nav-bar` | `title`, `leading`, `trailing` (≤2), `largeTitle`; each action takes `state` | 44 tall (96 large), in flow; every action a 44×44 target |
| `tab-bar` | `items: [{ icon, label, active?, badge?, state? }]`, `variant` (`standard` / `floating` / `fab`), `fab` | Pinned to the bottom, 49 + the inset; 2–5 labeled tabs; `fab` adds a raised 56px centre action |
| `button` | `label`, `icon`, `iconPosition`, `variant`, `size` (`xs` 24 / `sm` 32 / `md` 44 / `lg` 52), `ariaLabel`, `disabled`, `state` | `md` meets the phone floor; `sm` and `xs` are mobile errors by design. An icon-only button takes `ariaLabel` as its accessible name (`aria-label` and `title`, never drawn) |
| `list-row` | `title`, `subtitle`, `leading`, `trailing` (`text` / `chevron` / `toggle` / `badge`), `divider`, `state` | 44 tall (56 with a subtitle); repeated rows count as reuse |
| `sheet` | `detent`, `grabber`, children | A bottom sheet over a scrim, padded past the home indicator |

`fill`, `stroke`, `color`, `iconColor`, `secondaryColor` (list-row subtitle and trailing) and `badgeColor` (badges) override the token defaults.

To draw a phone on a page, put the primitives in a frame with a px `width` and `height`, narrower than the page: its `status-bar`, `tab-bar` and `home-indicator` pin to that frame instead of the screen (unless you set their `position`).

`position: "fixed"` pins a node to the screen (the root's width × height is the viewport; content taller than it scrolls and the root grows with it, keeping its bottom padding), `"sticky"` sticks at its `y` while its container scrolls; `bottom` and `right` join `x` / `y`. The renderer raises the root's padding to at least the reach of any pinned `status-bar`, `tab-bar` or `home-indicator`, so content never starts or ends under chrome:

```
I("document", { type: "status-bar" })
I("document", { type: "nav-bar", title: "Settings", largeTitle: true })
list=I("document", { type: "frame", layout: "vertical" })
I(list, { type: "list-row", title: "Notifications", leading: { icon: "bell" }, trailing: { toggle: true }, divider: true })
I(list, { type: "list-row", title: "Account", subtitle: "ada@example.com", leading: { initials: "AL" }, trailing: { chevron: true } })
I("document", { type: "tab-bar", items: [{ icon: "house", label: "Home" }, { icon: "settings", label: "Settings", active: true }] })
I("document", { type: "home-indicator" })
```

The mobile ruleset judges them (see [`canvas_evaluate`](#canvas_evaluate)); [GUIDELINES](docs/GUIDELINES.md#mobile-vocabulary-primitives-and-pinning) has the pinned-CTA-bar idiom.

#### Desktop-app primitives

Application screens (`type: "desktop-app"`) are built from eight primitives on the 24 / 32 / 40 / 48 density ladder, coloured from `$accent`, `$accent-tint`, `$border`, `$border-strong`, `$text-primary`, `$text-secondary` and `$danger` (neutral fallbacks unthemed). Labels truncate to one line with an ellipsis and keep their full text as a `title`. On web and desktop-app canvases each one except `property-row` and `divider` is a pointer target held to the 24px floor; a hand-built frame is not.

| Type | Key props | What it is |
|---|---|---|
| `link` | `label`, `icon`, `iconPosition`, `external`, `ariaLabel`, `state` | A standalone text action, at least 24 tall; with a numeric `height` never narrower than tall (on a phone the census wants 44: `height: 44`). With no `label` it hugs its glyphs (14px wide, 30 with `external`) and needs an `ariaLabel` (rendered as `aria-label` and `title`). A `text` node can hold inline links instead: `links: [{ start, end }]` character ranges of its content, drawn underlined and exempt from the 24px floor |
| `text-input` | `value`, `placeholder`, `icon`, `size` (`sm` 32 / `md` 40 / `lg` 44, the phone size), `rows`, `error` (a message), `disabled`, `state` | A field whose border (`$border-strong` when the design system has it) is its only boundary; `error` draws an icon and the message below and turns the border `$danger` |
| `nav-item` | `label`, `icon`, `count`, `dotColor`, `active`, `depth` (0 / 1), `collapsed`, `state` | A 32px sidebar row. `active` draws an `$accent-tint` fill, a 2px `$accent` bar and a heavier label; `collapsed` is the 32×32 rail form, with the label as its accessible name; `dotColor` is an identity dot, never counted as an accent |
| `tabs` | `items: [{ label, count?, active?, disabled?, state? }]`, `variant` (`line` / `contained`), `size` (`sm` 32 / `md` 40) | One tablist; each tab is its own target. The active tab gets an indicator (`line`) or an `$accent-tint` fill (`contained`); only the line underline is measured by `desktop-app-state-contrast` |
| `tree-row` | `label`, `depth`, `expanded` (absent for a leaf), `icon`, `active`, `state` | A 32px row indented 16px per level, with a chevron when `expanded` is set; `active` draws an `$accent-tint` fill, a 2px bar in `iconColor` (`$accent` by default) at the row's left edge at every depth, and a heavier label |
| `menu-row` | `label`, `icon`, `shortcut`, `checked`, `destructive`, `disabled`, `submenu`, `state` | A 32px menu item; the shortcut right-aligns in a muted `kbd` style, `destructive` uses `$danger` |
| `property-row` | `label`, `labelWidth` (96), one child | An inspector row: a muted label column, then its value (a control, a `text-input`, a `button`, a text). A control that is its only target is measured by the row's box. The row's `label` names a control directly inside it; with a blank label only text inside the row itself does (a sibling row's text does not count). The other desktop-app primitives drop any children |
| `divider` | `orientation` (`horizontal` / `vertical`), `inset` | A 1px `$border` hairline; vertical dividers separate panes |

`fill`, `stroke`, `color`, `iconColor` and `secondaryColor` override the token defaults (`tabs.fill` is the contained variant's active background). A canvas that holds a `nav-item`, `tabs`, `tree-row`, `menu-row` or `property-row` must declare its type (`desktop-app-artboard`).

**Element states.** `state: "hover" | "focus" | "pressed" | "disabled"` on a `button`, `link`, `text-input`, `nav-item`, `tree-row`, `menu-row`, `list-row` or control (`toggle`, `checkbox`, `radio`, `select`; on the item for `tabs`, `tab-bar`, `nav-bar` actions, `modal` actions and a `toast` action) draws that state from the design system's state tokens: hover, focus and pressed layer the label colour over the fill, or over what is behind a target with no fill (8 / 10 / 10%), focus adds a 2px `$focus-ring` at a 2px gap (inside the box for a tab and a tab-bar item), and disabled renders in `$text-primary` at `disabledContent` 38% (a drawn fill or border at `disabledContainer` 12%) when the `state` tokens set either disabled opacity (a lone one takes the other's Material value), else at 0.5 in the target's own colours. An authored `opacity` wins. It is for a states sheet or a screenshot; the evaluator never needs a state drawn: on a desktop-app canvas four rules compute each target's focus ring, active indicator, disabled look and boundary from the scene (`desktop-app-focus-visible`, `desktop-app-state-contrast`, `desktop-app-disabled`, `desktop-app-boundary`, in the rules table below). `state: "disabled"` counts as disabled wherever `disabled: true` does: it leaves the tab order, the 24px census and the primary count (the phone's 44px census still measures a disabled target). Other node types ignore it.

#### Overlays

Six overlays draw screen states: an open menu, a comment popover, a confirm dialog, a toast. Put each in a state variant (`canvas_add_variant` with `menu-open`, `comment-open`, `confirm-delete` or `toast`); coverage lists those states and never demands them. Wherever an overlay sits in the tree, it renders in one layer after the content, so a pane never clips it and a sticky bar never covers it. `x` / `y` are offsets from the root's top-left, not from the parent. Layers are fixed by kind, with no z-index property: `popover` and `menu` 400, the modal's scrim 500, `modal` and `drawer` 510, `toast` 600, `tooltip` 800. `anchor` names the node that opens an overlay; it is never rendered, and `desktop-app-overlay` checks that it names something clickable. Colours come from `$bg-surface`, `$border`, `$text-primary` and `$text-secondary`, depth from `$elevation.overlay`.

| Type | Key props | What it is |
|---|---|---|
| `tooltip` | `text`, `x`, `y` | A short hint, inverted, wrapping at 240px; never renders children |
| `popover` | `x`, `y`, `size` (`xs` 192 / `sm` 320 / `md` 480 / `lg` 640), children | A panel (vertical, 12px padding by default) for a comment box or a filter form |
| `menu` | `x`, `y`, children (`menu-row`s, `divider`s) | A menu at least 192 wide, hugging its rows |
| `modal` | `title`, `size` (`sm` 480 / `md` 640 / `lg` 960), `actions: [{ label, variant?, state? }]`, `closeLabel`, `controlSize` (`xs` / `sm` / `md` / `lg`: 24 / 32 / 44 / 52, default `sm`), children | Centred over its own full scrim, with a close button named "Close"; `controlSize` sizes the close button and actions (`md` meets the 44px phone floor); actions right-aligned, the filled one (`primary` or `destructive`) rightmost, an action with no variant `secondary` |
| `toast` | `text`, `tone` (`neutral` / `success` / `warning` / `danger`), `action: { label, state? }`, `controlSize` (the action's button size, default `xs` 24) | Bottom-centre, 24px above the artboard's edge; the tone colours a leading glyph; `controlSize: "md"` gives the action the 44px phone size |
| `drawer` | `size` (`sm` 320 / `md` 480), `scrim`, children | A panel pinned to the right edge at full height |

```
I("document", { type: "modal", title: "Delete \"Checkout\"?", actions: [{ label: "Cancel" }, { label: "Delete", variant: "destructive" }] })
```

A modal and a drawer are panes of their own for `desktop-app-current` and `desktop-app-primary-count`; a modal's close button and actions and a toast's action are pointer targets. An undeclared canvas holding an overlay warns until it declares a type (`desktop-app-artboard`); web and mobile canvases may hold overlays freely. On a desktop-app canvas `desktop-app-overlay` warns on a second modal, a tooltip with children, a long table or a sideways scroller inside a modal, an overlay that leaves the viewport, and a popover or menu under the scrim of a modal or a drawer with `scrim: true` (popovers and menus stack below it); a second toast, a danger toast and an anchor that names nothing clickable are infos.

### `find_nodes`

Find nodes by what they are — property values, text content, or name — instead of hand-tracking ids. Read-only; the query twin of `replace_matching_properties`.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `match` | object? | Property/value predicate, AND across keys — e.g. `{ "fontSize": 30 }` (token refs match literally, structured values by shape) |
| `text` | string? | Case-insensitive substring match on text content — e.g. `"$1.52M"` |
| `name` | string? | Exact match on the node name — e.g. `"YearTable"` |
| `scope` | string? | Node ID — limit the search to this subtree (inclusive) |
| `type` | string? | Only match nodes of this type (`text`, `frame`, …) |

All provided filters AND together (at least one is required). **Returns** `{ count, matches }` where each match is `{ id, type, name?, path }` — `path` is the named ancestor chain (`"Document / Table / Row 2 / text"`), so you can tell which match you want before editing it.

### `replace_matching_properties`

Bulk property edit: find every node whose properties equal **all** the `match` entries and apply the `set` properties to each — one call instead of one `U()` op per node.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `match` | object | Property/value predicate, AND across keys — e.g. `{ "width": 110 }` or `{ "fill": "$secondary-container" }` (token refs match literally; structured values like `shadows` match by shape) |
| `set` | object | Properties to write on every matched node — e.g. `{ "width": "100%" }`. Can't change `id`/`type` |
| `scope` | string? | Node ID — limit matching to this subtree (inclusive). Default: whole document |
| `type` | string? | Only match nodes of this type (`text`, `frame`, …) |
| `dryRun` | bool? | Preview the matched nodes + count without writing |

**Returns** `{ ok, count, matches, dryRun? }` where `matches` is `[{ id, type, name? }]`; `dryRun: true` is present only on preview calls. Preview with `dryRun: true` before wide matches — a value like `width: 150` can match more nodes than intended.

### `create_component`

Promote an existing subtree to a reusable component — the subtree moves into the canvas's component registry and an `instance` node takes its place, render-identical. Answers the evaluator's "no component instances found" advisory with a one-call action.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `nodeId` | string | Root of the subtree to promote (not the document root, not an existing instance) |
| `name` | string? | Component name (default: the node's name, then type); seeds the componentId slug |

**Returns** `{ componentId, instanceId, name, overridableChildren }` — `overridableChildren` lists the named descendants that instance `overrides` can target (overrides match children **by name**). Stamp more copies via `batch_design`: `I("parent", { type: "instance", componentId, overrides: { "Title": { content: "…" } } })`.

### `copy_nodes`

Copy subtrees from one canvas into another (or duplicate within one) — the cross-canvas reuse `C()` can't do. Component definitions referenced by the copied trees travel along automatically.

| Param | Type | Description |
|-------|------|-------------|
| `fromCanvasId` | string | Source canvas |
| `nodeIds` | string[] | Roots of the subtrees to copy |
| `toCanvasId` | string | Target canvas (may equal the source to duplicate) |
| `parentId` | string? | Target parent (default: the target document root) |
| `index` | number? | Insert position (default: append) |

**Returns** `{ ok, copied, idMap, rootIds, copiedComponents }` — `idMap` maps every source node id to its new id; a componentId collision with a *different* def re-keys the incoming def and remaps the copied instances.

### `screenshot`

Render canvas to PNG (returned as base64 image).

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `nodeId` | string? | Specific node to capture |
| `width` | number? | Viewport width (default: the canvas's artboard width) |
| `height` | number? | Viewport height (default: the canvas's artboard height) |
| `fullPage` | boolean? | Capture the whole design instead of one viewport — default false, so existing captures (diffs, responsive sets, the pattern gate) are byte-identical. A canvas taller than its artboard otherwise cuts off at the artboard height. The capture grows to the content, so `position: "fixed"` elements land at its ends (a bottom-pinned tab bar at the bottom of the image). `export` takes the same option (ignored for PDF, which paginates) |
| `scale` | number? | Device scale (default 2) |
| `theme` | string? | `"dark"` renders the design system's dark token layer (`dark.colors`/`dark.elevation` overrides); default light — a no-op without a dark layer |

### `read_nodes`

Read node data from the scene graph. Already know the id(s)? This is the tool. If you don't — you're hunting for a node by what's on it — use `find_nodes` instead of eyeballing this tree.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `nodeIds` | string[]? | Node IDs to read (default: root) |
| `maxDepth` | number? | Max traversal depth (default 5) |

### `snapshot_layout`

Get computed bounding boxes via browser rendering.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `nodeId` | string? | Root node to start from |
| `maxDepth` | number? | Max depth (default 10) |

Returns `{ nodeId, x, y, width, height, children? }` per node (a node inside a component instance appears under its expanded id, `"<instanceId>/<childId>"`, so two instances never share an id; `batch_design` cannot address it, so edit the component or override the child on the instance) — plus, on any node whose content exceeds its box, overflow data (`scrollWidth`/`clientWidth`/`scrollHeight`/`clientHeight` and an `ellipsis` flag for designed truncation): the same capture `canvas_stress` uses to detect clipping. On a primitive, `truncated: true` when one of its own labels is cut by its ellipsis, and `labels` (`[{ chars, scrollWidth, clientWidth }]`, one per own label, in order) on every `tabs` node and on any primitive with a cut label. Overlays (`tooltip`, `popover`, `menu`, `modal`, `toast`, `drawer`) render in a layer after the root: from the root they are listed as its last children wherever they sit in the tree, at root coordinates, and a modal (or a drawer with `scrim: true`) carries `scrim: { x, y, width, height }`, the rect its scrim covers.

### `generate_scale`

Derive, don't hand-pick: a named ratio + a base size → a full modular **type scale** (`text-xs` … `text-3xl` typography tokens) and a paired **space scale** (`space-3xs` … `space-3xl`, `md` = 1× base), written to the workspace / project / canvas token layer of your choice. Craft defaults are baked into every step — line-height bands (1.5 body / 1.35 subhead / 1.2 display) and negative display tracking — so the tracking advisory and the type-scale ratio check are satisfied by construction (generated sizes are declared as tokens, which pins them). Usage-dependent typography checks — measure, unique-size count, tabular numerals — still depend on how you apply the scale.

| Param | Type | Description |
|-------|------|-------------|
| `ratio` | string \| number | `minor-second` (1.125), `major-second` (1.2), `minor-third` (1.25), `major-third` (1.333), `perfect-fourth` (1.5), `golden` (1.618) — or a number in (1, 2.2] |
| `baseSize` | number? | Body size the scale pivots on (default 16) |
| `stepsDown` / `stepsUp` | number? | Steps below/above base (defaults 2 / 4) |
| `fluid` | object? | `{ minViewport?, maxViewport? }` — emit Utopia-style `clamp()` type sizes interpolating from ~85% at the small viewport to full size at the large (space stays static by design) |
| `canvasId` / `projectId` / `workspaceId` | string? | Exactly one — the token layer written to |

Returns the generated tokens plus `overwrote` (existing names replaced). Reference results as `fontSize: "$text-lg"` (the full token spec applies through the ref) and `gap: "$space-md"`. Fluid `clamp()` sizes render as-is and are exempt from the numeric scale checks.

### `generate_design_system`

The headline call for a new project's look: **one seed color + one personality → the complete design language**, deterministic, no API key. It composes `generate_color_system` and `generate_scale`, then adds everything those engines have no opinion about:

- **A curated font pairing**, loaded through the font pipeline so the first screenshot renders real faces — `technical` = Space Grotesk + Inter, `editorial` = Fraunces + Source Sans 3, `soft` = Plus Jakarta Sans + Inter, `data-dense` = Inter + a JetBrains Mono `figures` role; `fonts: { display, body, mono? }` replaces the pair.
- **Typography roles** the structures speak — `$display`, `$heading`, `$title` (page/screen titles — one step below `$display`), `$text-lg` / `$text-sm` (untracked in-between sizes for card titles, nav, prose, and metadata), `$body`, `$label`, `$caption` (+ `$figures` with a mono face) — with per-role weight and tracking, alongside the `text-xs`…`text-3xl` steps. `$label` is the one *tracked* role (it carries `letterSpacing`), so structures reserve it for genuine control/CTA/table-header labels and use `$text-sm` for ordinary prose — labeling prose as `$label` reads as a section eyebrow to the cliché census.
- **A radius stance** (`radius-sm/md/lg` — e.g. 6/10/14 for `technical`, 12/16/20 for `soft`) and a **density stance** (the space scale pivots on the personality).
- **`chart-1`…`chart-6`** — a categorical series palette hue-walked from the seed (≥ 30° apart, purple band avoided unless the seed itself is purple, each ≥ 3:1 on both themes' surfaces per WCAG 1.4.11) for chart segments, series, and legend dots. Near-neutral seeds anchor at a stable blue and say so in the result (`rangeNote`).
- **`accent-tint` / `success-tint` / `warning-tint` / `danger-tint` / `neutral-tint`** — the tint layer: soft same-hue surfaces for status chips, icon tiles, pill badges, and initials avatars. One pairing rule: tint as the fill, base color as the ink (`fill: "$success-tint"` + `color: "$success"`) — AA by construction, dark layer included. A canvas without them (unthemed, or styled by a preset) derives each tint from its ink in the surface's light or dark mode, and `$danger` from `$error`.
- **`focus-ring` / `border-strong`** — the control colors, each at 3:1 or more (WCAG 1.4.11) in both themes: `focus-ring` against every `bg-*` and `-tint` token, `border-strong` against `bg-primary` and `bg-surface`, for a control whose border is its only boundary.
- **`state`** — element-state opacities (`hover` 0.08, `focus` 0.10, `pressed` 0.10, `disabledContent` 0.38, `disabledContainer` 0.12; Material 3's values), written to the layer's `state` section. The result reports them as `state`, and the two control colors as `controls`.
- **`$elevation.flat` / `raised` / `floating` / `overlay`** — layered soft shadow tokens referenced from any node as `shadow: "$elevation.raised"`. The dark layer **re-states** each depth (stronger black ink) so elevation reads on dark surfaces instead of vanishing.
- **`$motion` defaults** (`fast` / `base` / `slow`) tuned to the personality's temperament.

| Param | Type | Description |
|-------|------|-------------|
| `seed` | string? | The brand color everything derives from (`#RRGGBB`). Required unless the target project has a `design_direction` and you pass neither `seed` nor `fonts` |
| `fonts` | object? | `{ display, body, mono? }` — faces that replace the personality's pair (a missing `mono` keeps the personality's); the personality still sets radii, density, motion and the type scale |
| `personality` | string | **Required** — `technical`, `editorial`, `soft`, or `data-dense`: how the product behaves. Dashboards → `data-dense`, developer tools and admin panels → `technical`, consumer apps → `soft`, long reading → `editorial`. A screen in a project with a `design_direction` takes its faces from the direction, whatever the personality |
| `baseSize` / `ratio` | number? | Override the type pivot / scale ratio. On a canvas declared `type: "mobile"` the pivot defaults to the device body size (17px; 16px for `data-dense`), on one declared `type: "desktop-app"` to 14px (13px for `data-dense`); `baseSize` still wins. The result reports the pivot as `baseSize` + `baseSizeSource` (`"explicit"`, `"personality"`, `"mobile"` or `"desktop-app"`). |
| `canvasId` / `projectId` / `workspaceId` | string? | Exactly one — the token layer written to |
| `preserveInherited` | boolean? | Canvas scope only. Default `true` — see "Inherited tokens" below. Pass `false` to write the generated language whole. |

Same seed, different personality = a visibly different product. The two single-purpose generators below stay for targeted regeneration (just the palette, just the scale).

**From a direction.** A personality is how the product behaves, not what it is about, so none of them is "the marketing one". When the target project (`projectId`, or the canvas's project) has a `design_direction` and the call passes neither `seed` nor `fonts`, the chosen candidate's accent is the seed and its faces replace the personality's pair. Its ground and ink are written as `$bg-primary` and `$text-primary` when they read at 4.5:1 or better; otherwise the generated ones stay. The result adds `fromDirection: true`, `direction` (`{ seed, chosen, name }`) and `groundInk` (`{ applied, ground, ink, contrast, note? }`, the note saying why a pair was kept out). Passing `seed` or `fonts` leaves the direction unused. At canvas scope an inherited `$bg-primary` / `$text-primary` is kept as usual (see "Inherited tokens" below); `groundInk.applied` then reads `false` with a note, because it reports what the canvas resolves.

**Inherited tokens (canvas scope).** A token the canvas already resolves through an inherited workspace/project design system is kept instead of silently overwritten, and reported back so you can act on it rather than guess:

- `preservedFromDesignSystem` — ordinary preserved tokens. For typography, preservation is **field-wise**: an inherited token that's only partially specified (e.g. `{ fontSize: 13 }`) is merged with the generated role rather than shadowing it whole, so the personality's `fontFamily`/`fontWeight`/`tracking` still land; the entry's `filledFromPreset` names which fields the preset contributed. A fully-specified inherited token is preserved as-is.
- `designSystemConflicts` — preservations that land on a token in the semantic vocabulary this call itself defines (the surface/ink/border/accent semantics, the **status colours** and their paired `-tint` layer, the `$chart-*` range, and the type roles). Keeping an inherited value there means two design languages on one screen — e.g. a near-black `border` surviving onto a freshly generated light-green system. Status colours matter as much as surfaces: they are AA-tuned against the generated page, and the tint layer is paired with them, so an inherited `success` keeps pairing with the **generated** `success-tint` and fails contrast. Each entry adds `why` and `fix`.
- Pass `preserveInherited: false` to skip all of this and write the generated language whole (the right call when this canvas should *be* the new system, not a blend of two). The response's `typographyRoles` always reports what the canvas actually resolves, which differs from the generated values exactly when preservation fired.

Same contract, same field names, as `apply_preset` and `generate_color_system`.

### `generate_color_system`

One seed color → a full perceptual color system, written to the workspace / project / canvas token layer of your choice:

- **`primary-50` … `primary-900`** — an OKLCH ramp with perceptually even lightness steps and chroma tapered at the extremes; out-of-gamut colors clip toward lower chroma, never hue-shift. (The hand-rolled conversions are validated against Chrome's own `oklch()` parsing.)
- **`neutral-50` … `neutral-900`** — a matched neutral carrying a whisper of the seed's hue: never dead grey, never visibly tinted.
- **`success` / `warning` / `danger`** — status colors, hue held, each darkened from the shared band until it clears WCAG AA (4.5:1) **as text on the generated light page surface** (the off-white `bg-primary`, not pure white — the stricter target, so passing there implies passing on white too) — the invariant is shared contrast, not shared lightness (a raw shared-lightness danger red can read under 4:1).
- **Semantic tokens** — `bg-primary`, `bg-surface`, `bg-elevated`, `text-primary`, `text-secondary`, `border`, `accent`: the same vocabulary the structure scaffolds already use. Text and accent steps are picked by **measured contrast** — every semantic text/surface pair clears WCAG AA *by construction*.
- **`chart-1` … `chart-6`** — the categorical series palette: a deterministic hue walk from the seed, ≥ 30° apart pairwise, purple band skipped unless the seed itself is purple, each color pushed until it clears the 3:1 graphical-object floor (WCAG 1.4.11) on both themes' surfaces. A near-neutral seed (no meaningful hue) anchors the walk at a stable blue instead of amplifying noise, and the response's `rangeNote` says so.
- **`accent-tint` / `success-tint` / `warning-tint` / `danger-tint` / `neutral-tint`** — the tint layer: soft same-hue washes for status chips, icon tiles, pill badges, and initials avatars, each backed off until its paired base color (`accent`, `success`, …) clears AA text contrast on it. Pairing rule: tint as the fill, base color as the ink.
- **`focus-ring` / `border-strong`** — the control colors, each at 3:1 or more (WCAG 1.4.11) in both themes: `focus-ring` against every `bg-*` and `-tint` token, `border-strong` against `bg-primary` and `bg-surface`, for a control whose border is its only boundary.

| Param | Type | Description |
|-------|------|-------------|
| `seed` | string | The brand color everything derives from (`#RRGGBB`) |
| `canvasId` / `projectId` / `workspaceId` | string? | Exactly one — the token layer written to |
| `preserveInherited` | boolean? | Canvas scope only. Default `true` — see "Inherited tokens" under `generate_design_system` above. Pass `false` to write the generated palette whole. |

The **dark theme ships in the same call**: the semantic dark mapping (Radix pattern: a reversed walk of the same ramps, AA-checked against its own surfaces) is written to the layer's `dark.colors` override — `theme: "dark"` on screenshot/export renders it, and `canvas_evaluate` contrast-checks both themes from then on. The status colors get a second pass here too: the light-tuned `success`/`warning`/`danger` are re-lit (hue held) until each clears AA against `bg-elevated` (the lightest dark surface — the stricter target), so a `$danger` message reads in both themes. The categorical and tint layers get dark counterparts too (`dark.colors` carries `chart-1`…`chart-6` and the `-tint` tokens re-lit for the dark surfaces), written in the same call. Canvas scope honors the inherited-design-system contract, same as `apply_preset` and `generate_design_system`: ordinary preservations report as `preservedFromDesignSystem`, and a preserved value that lands on a token this call's own semantic vocabulary (`bg-surface`/`text-primary`/`border`/`accent`) reports as `designSystemConflicts` with a `why`/`fix` instead.

### `get_variables` / `set_variables`

Read and write design tokens (colors, spacing, radius, typography — plus `elevation` shadow tokens, a `dark` override layer, `state` opacities (`{ hover, focus, pressed, disabledContent, disabledContainer }`, each 0–1; `generate_design_system` writes 0.08 / 0.10 / 0.10 / 0.38 / 0.12), and `motion` tokens: `{ duration, easing }` pairs referenced from nodes as `transition: "$motion.<name>"`). Use `$tokenName` in node properties to reference variables. The `dark` layer is SPARSE, keyed by token name: anything not overridden inherits the light value — colors AND elevation can both carry a dark override; it drives `theme: "dark"` renders and the dual-theme contrast check.

```json
{
  "colors": { "primary": "#e94560", "bg": "#1a1a2e" },
  "spacing": { "sm": 8, "md": 16, "lg": 24 },
  "radius": { "sm": 4, "md": 8 },
  "elevation": { "raised": [{ "x": 0, "y": 2, "blur": 4, "spread": -1, "color": "rgba(16,24,40,0.08)" }] },
  "motion": { "fast": { "duration": 150, "easing": "ease-out" } }
}
```

Reference an elevation token from a node as `shadow: "$elevation.raised"` (resolves to the layered `shadows` array; an explicit `shadows` on the node wins).

Then use in nodes: `{ fill: "$primary", padding: "$md", cornerRadius: "$sm", transition: "$motion.fast" }`

A name defined in both `spacing` and `radius` (the presets define `sm`, `md` and `lg` in both) resolves by the property it sits on: `cornerRadius` reads `radius` first, so `cornerRadius: "$sm"` above is 4; every other property reads `spacing` first, so `padding: "$md"` is 16.

`get_variables` leaves out a colour still holding an old scaffold seed (`accent-tint` `#152A47`, `success-tint` `#0F2E1B`, `warning-tint` `#33260A`, `danger-tint` `#3A1715`, `neutral-tint` `#25282D`, `danger` `#F87171`, matched by name and value, any case): it counts as unset, so an inherited value or the derived one shows through, and the canvas's `sha256r:` version hash moves once (an approval recorded on it reads STALE). The stored JSON is untouched. A `$ref` no token defines is an `unknown-token` warning (see `canvas_evaluate`); copy props (`content`, `label`, `value`…) never resolve.

### `workspace_set_design_system` / `workspace_get_design_system` / `workspace_apply_preset`

Set tokens at the workspace level — every project + canvas under the workspace inherits them. Resolution order at render is `canvas.variables` (override) → `project.designSystem` → `workspace.designSystem` → built-in defaults, with the rightmost layer winning. Per-category merge: setting only `colors` doesn't reset `spacing`.

```json
workspace_set_design_system({
  workspaceId: "...",
  variables: {
    colors: { primary: "#f59e0b", bg: "#0a0a0a" },
    spacing: { sm: 8, md: 16, lg: 24 }
  }
})
```

`workspace_apply_preset({ workspaceId, preset })` is a shortcut that copies a named preset (`"dark"`, `"light"`, `"material"`, `"minimal"`) into the workspace.

### `design_direction`

Commit a project to **one direction** before building any of its screens (a landing page, an app screen, a store, a dashboard, a phone screen), so the design is built around an idea from the product's world instead of the look a model reaches for when the brief leaves the aesthetic open. Ask the user product questions only, then roll: write 5 to 7 candidates and framesmith picks one by seed, so the model's favourite does not win by default. If the user is present, show them every candidate with the pick marked; they may keep it, choose another or ask for a new roll. If nobody is there, build the pick.

| Param | Type | Description |
|-------|------|-------------|
| `projectId` | string? | Project the direction belongs to (one direction per project). Required for every action except `canvasId` + `review` |
| `candidates` | object[]? | Roll: 5 to 7 candidates, each `{ name, world, thesis, refuses, palette: { strategy, ground, ink, accent }, type: { display, body }, signature, firstScreen, pinned? }` |
| `seed` | string? | With `candidates`: 16 hex characters to reproduce a pick |
| `choose` | number? | Set the chosen candidate by index (the user picked it) |
| `clear` | boolean? | `true` removes the project's direction |
| `conventional` | `{ reason }`? | Only when the user said in their own words that the project should look conventional: `reason` quotes them. Stands in for a direction: no roll, no review, no `default-look` tell, every other check still applies. Never chosen by the agent |
| `canvasId` + `review` | string + object[]? | Record a review of that canvas's build against its project's direction: `[{ id, pass, note?, evidence? }]` answering every question in `canvas_evaluate`'s `directionReview.checklist`; a failing answer needs a `note`, and a passing `"first-screen"`, `"signature"` or `"world"` answer must cite `evidence`, the node ids that show it |

With `projectId` and none of `candidates`, `choose`, `clear` and `conventional`, it reads the record. `canvasId` and `review` go together and exclude every project parameter. In a candidate, `world` is the object or material the page is built around ("the side of a 50 lb box of clay"), `thesis` the one idea it owns, `refuses` the default look it rejects, `signature` the one element that carries the idea and `firstScreen` what the first viewport shows. `palette.strategy` is `"quiet"` (neutral ground, one accent), `"one-colour"` (one strong colour carries large areas), `"several"` (three or four named colours) or `"drenched"` (the surface is the colour); `ground`, `ink` and `accent` are `#RRGGBB`. `pinned: { look, reason }` is only for a default look the user asked for in their own words (`look: "warm-paper"`).

A roll is refused, naming the problem, when a field is missing or empty, or when two candidates share a name, a world (case and spaces ignored) or both faces, or when more than one candidate without a pin falls in a default look (its ground and display face together, as the `default-look` tell reads a page). The pick is the seed (64 random bits) modulo the number of candidates; rolling again replaces the record.

Returns `{ projectId, direction: { candidates, seed, chosen, chosenBy, at } | null, chosen, conventional?: { reason, at }, next? }`; `chosenBy` is `"seed"` or `"user"`. The record lives in `directions.json`, beside `workspace.json` in a bound repo and in `~/.framesmith/` otherwise, keyed by project id. It is read on every call, so a pulled change applies at once, and a file that cannot be parsed is reported and never overwritten. A page structure stamped while the project has a direction records the direction's seed in `metadata.provenance.direction`. `generate_design_system` reads this record: with the project's id and neither `seed` nor `fonts`, it writes the chosen candidate's accent, faces, ground and ink (run it again after `choose`). A review returns `{ canvasId, status: "passed" | "failed", versionHash, versionHashUnchanged: true, failed?, evidenceProblems?, next? }`: `failed` lists the failing answers, `evidenceProblems` what the check of the cited evidence found, and `next` says to fix them and review the new version. framesmith renders the page once at the artboard size when the review is recorded (so this action needs Chrome) and checks the evidence: some `first-screen` evidence must start inside the first viewport, all `signature` evidence must render, and `world` evidence must sit in at least half of the page's **regions**: blocks at least 120px tall and wide. On a scrolling page with three or more such blocks those are its sections; when the root holds fewer than three, framesmith replaces the largest with its own qualifying children (up to three steps, never with nothing) until it finds at least three, so a sidebar and a main pane become the sidebar plus the main pane's panels. A slim nav, toolbar or icon rail is never a region. Evidence counts for the region it sits in; a node that wraps several regions counts for all of them only when it paints a surface of its own (a fill different from what it sits on, a stroke, a shadow or a picture), never a layout wrapper, and the canvas root counts for none. A failing world check names the regions the idea is missing from; a page with no region at all (no block at least 120px tall and wide) fails it and says to build the page in regions. Evidence that fails the check fails the review; a node id that does not exist refuses it, and so does a canvas that changed while the check ran (record again). All four ids must be answered, a failing answer needs a note, and the project must already have a direction. A conventional project refuses a review and a `choose`; rolling candidates replaces the conventional record and `clear` removes it. The answers are stored in `metadata.directionReview` as `{ hash, seed, chosen, at, answers, evidenceProblems? }`, each answer being `{ id, pass, note?, evidence? }`.

### `project_set_design_system` / `project_get_design_system` / `project_apply_preset`

Same shape, but at the project layer between workspace and canvas. Use for sub-brand overrides (e.g., a `Marketing` project that overrides one color while inheriting everything else from the workspace).

### `get_fonts` / `set_fonts`

**Fonts load by name automatically** — naming a `fontFamily` in a typography token (or on a node) resolves it from Google Fonts at token-write time, with a render-time backstop catching anything else. Binaries are cached under `~/.framesmith/fonts/`, so renders are offline and deterministic after the first resolve; `typography.body.fontFamily` becomes the document default. `"mono"` / `"sans"` are generic shorthands that render as CSS `monospace` / `sans-serif` — no registration, no network. An unresolvable or unreachable family renders in the fallback stack **and** adds a `Font warnings` item to the screenshot/export result, and the next render tries again; `batch_design` additionally warns at write time when a call sets a `fontFamily` that nothing can serve yet.

`set_fonts` covers explicit registration. Three forms, combinable — with a stylesheet URL, the faces register under **your** `family` label (so `{ "family": "mono", "url": "<css2 URL>" }` upgrades every `fontFamily: "mono"` node to the real face; the result's `aliased` field shows the mapping):

```json
{
  "families": ["Inter", "JetBrains Mono"],
  "fonts": [
    { "family": "Inter", "url": "https://fonts.googleapis.com/css2?family=Inter:wght@400;700" },
    { "family": "Brand Face", "url": "https://example.com/brand.woff2", "weight": 400 }
  ]
}
```

- `families` — resolve by name from Google Fonts and merge into the existing declarations.
- `fonts` with a Google Fonts CSS URL (`fonts.googleapis.com/css2?...`) — faces are extracted from the stylesheet automatically.
- `fonts` with a direct binary URL (`.woff2` / `.woff` / `.ttf` / `.otf` or a `data:` URI) — for non-Google sources.

`fonts` replaces declarations wholesale (pass `[]` to clear); `families` merges. The renderer emits `@font-face` blocks plus `<link rel="preconnect">` per remote origin, with `font-display: swap`.

Every render (screenshot, export, layout snapshot, evaluation, HTML import) waits for registered web fonts before capturing or measuring, for up to 10 seconds; a face that never arrives renders in the fallback rather than hanging the call.

### `export`

Export a canvas or specific nodes to files on disk.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `format` | string | `"png"`, `"jpeg"`, `"webp"`, or `"pdf"` |
| `outputPath` | string | Directory to save files |
| `nodeIds` | string[]? | Specific nodes to export (default: full canvas) |
| `width` | number? | Viewport width (default: the canvas's artboard width) |
| `height` | number? | Viewport height (default: the canvas's artboard height) |
| `scale` | number? | Device scale (default 2) |
| `theme` | string? | `"dark"` renders the design system's dark token layer (`dark.colors`/`dark.elevation` overrides); default light — a no-op without a dark layer |

Returns `{ exported: string[], versionHash }` — the exported file paths plus the canvas's design-content hash at export time (see `canvas_version`), so an exported artifact can be tied back to the exact design that produced it.

### `list_presets`

List available style guide presets. No params. Returns preset names and descriptions.

### `apply_preset`

Apply a style guide preset to a canvas. Merges preset design tokens into the canvas variables, and copies in any reusable components (`button`, `card`, `badge`) the preset defines so they can be instanced. The preset is recorded in `metadata.provenance.preset` and the per-project build log. It never changes the canvas's genre (`canvas_set_genre` owns that); a genre an older framesmith stored in the preset field is moved to `provenance.genre` first. The material preset relaxes the accent-hue and pure-black-white tells on its own, whatever the genre. Tokens the canvas already resolves through an inherited workspace/project design system are kept rather than overwritten and reported as `preservedFromDesignSystem` — for typography this merge is field-wise (a partially-specified inherited token, e.g. just `fontSize`, is filled out with the preset's other fields rather than shadowing the whole role); set them explicitly with `set_variables` if you want the preset's values instead. A colour on the canvas that still holds an old scaffold seed counts as unset, so the preset's value replaces it rather than being preserved.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `preset` | string | Preset name: `"dark"`, `"light"`, `"material"`, `"minimal"` |

### `list_structures`

List available layout structures — named scaffolds you stamp onto a canvas and then populate — for one canvas type. Returns each structure's name, `kind`, description, (for pages) taxonomy axes, its `anatomy` (the screen kind it realises), its `surface` (`web`, `mobile`, or `any` for a component that stamps on every type), `surfaces` (the types its anatomy is realised on), and for pages a `purpose`: `"marketing"` (`marquee-hero`, `bento-grid`, `stat-led`, `editorial-longform`, `pricing`) or `"product"` (the rest), which `apply_structure` stamps into `metadata.provenance.purpose`. Distinct from presets: structures define **layout skeleton**, presets define **color/token theme** — they compose.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string? | List what stamps on this canvas: its declared type picks the realisations (an undeclared canvas lists web). Passing it with `type` is an error. |
| `type` | `"web"` \| `"mobile"` \| `"desktop-app"`? | List for this canvas type instead. With neither, the web listing. |
| `projectId` | string? | If given, also return a `diversification` signal for the project (recently-built structures + a hint to differ on ≥ 1 axis), so you pick a shape that contrasts with recent work. Omit it to get just the structure list. |

Two kinds:

- **`page`** — whole-page scaffolds stamped once at the canvas root: `marquee-hero`, `bento-grid`, `stat-led`, `editorial-longform`, `split-workbench`, `catalogue` (with empty media slots for [`generate_image`](#generate_image)), `dashboard`, `auth`, `pricing`, `settings`, `onboarding`. Each is tagged on four independent axes — `heroTreatment`, `density`, `rhythm`, `alignment` — so you can deliberately vary page shape instead of defaulting to the same layout. Every page scaffold is regression-tested to score **> 95 with zero cliché tells** under the neutral default theme and all four presets (the pattern library's taste bar) and to pass `canvas_stress` CLEAN under long-text and i18n content, so it's a non-slop starting point you adapt, not boilerplate.
- **`component`** — reusable fragments stamped under **any** node via `targetId`, repeatably: `data-table` (header + 3 rows with avatar/name/email, role chip, status dot, right-aligned numeric cell, actions, and a pagination footer), `form-field`, `toolbar`, `stat-card` (the original name for the KPI-card anatomy below, kept as an alias), `toggle-row`, plus the state scaffolds `empty-state` (icon + title + hint + CTA — an empty screen is a first-run experience, not a void), `skeleton-table` (real header + skeleton rows matching `data-table` geometry, so the loaded table lands without layout shift), `skeleton-card`, and `skeleton-stat-card` (so a loading dashboard skeletons every data surface — the coverage check warns when a loading variant leaves a live region beside skeletoned ones). The dashboard micro-patterns: `kpi-card` (tinted icon tile + uppercase metric label + big tabular value + live sparkline + tinted delta pill — the dashboard structure stamps these), `status-chip` (the tint pair: `$success-tint` fill + `$success` ink), `segmented-control`, `breadcrumb`, and `initials-avatar`. A high-fidelity table costs one stamp instead of ~90 hand-placed nodes; a reference-grade KPI card costs one.

**Mobile realisations.** Each structure realises an anatomy for one canvas type. Six page anatomies have a mobile realisation for a `type: "mobile"` canvas, built from the mobile primitives (status bar, nav bar, list rows, buttons, a pinned tab bar or home indicator) and gated like the web set: > 95 with zero cliché tells and zero mobile-ruleset findings in fast mode (the default theme, the four presets' colours over a phone type scale, and every personality's generated phone system), zero mobile-ruleset findings in detailed mode (as stamped and with every list tripled), and a CLEAN full `canvas_stress` run unthemed and under every personality: `dashboard-mobile`, `settings-mobile`, `auth-mobile`, `onboarding-mobile`, and two mobile-first anatomies, `feed-mobile` (a list of rows) and `detail-mobile` (an item with a pinned primary action). Of the components, `form-field`, `stat-card`, `empty-state`, `skeleton-card`, `skeleton-stat-card`, `kpi-card`, `status-chip` and `initials-avatar` stamp on every type; the rest are web-only. The other web pages (`marquee-hero`, `bento-grid`, `stat-led`, `editorial-longform`, `split-workbench`, `catalogue`, `pricing`) have no mobile realisation.

**Desktop-app realisations.** Six page anatomies have a realisation for a `type: "desktop-app"` canvas, built from the desktop-app primitives (nav-items, tabs, property rows, text inputs, 24px icon buttons) and filling the window: the stamp sets the root's `overflow` to `"hidden"` so the root keeps the artboard's height, and every pane scrolls on its own. They are `split-workbench-app` (a sidebar, a header with a pane toggle, a work area and a detail panel), `list-detail-app` (navigation, a searchable list and a detail pane with a "nothing selected" placeholder), `editor-inspector-app` (a work area with a tool strip beside a 70/30 inspector of tabs and property rows), `browser-app` (a filter bar over an adaptive grid of item cards), `dashboard-app` and `settings-app`. Two components join them: `data-table-app` (a 32px toolbar, header row, body rows and pager, Carbon's density ladder) and its loading state `skeleton-table-app`. They are gated like the other sets, and harder: > 95 with zero cliché tells, zero desktop-app findings at any severity and zero warnings or errors in fast mode, under the default theme, the four presets merged after the stamp, every personality on three seeds, and a workspace design system inherited from above; in detailed mode, as stamped and with every list tripled; a CLEAN `canvas_stress` run unthemed and under every personality, at 1440×900, 1280×800 and 1024×768; tripled content scrolling inside its pane without squashing a row; and `data-table` stamped into each realisation's wide pane at 1440, 1100 and 1024 wide, wherever that pane is at least 480px wide (its documented minimum). `list-detail`, `editor-inspector` and `browser` exist only on desktop-app.

### `apply_structure`

Stamp a layout structure onto a canvas and return the placeholder node IDs to populate. Scaffolds are token-driven, not hard-coded: every scaffold's spacing, radius, elevation, and typography — all of it, every text node's `fontSize`, not just titles — reference `$space-*` / `$radius-*` / `$elevation.*` / the type-role tokens (`$display`/`$title`/`$heading`/`$text-lg`/`$text-sm`/`$body`/`$label`/`$caption`, plus the usual `$color` tokens), so once a project has a generated design system, stamping a pattern already reads in its density, depth, and voice — no re-theming pass needed, and no scaffold can inject a size the generated scale doesn't have. `apply_structure` seeds neutral defaults (the pre-generator literal values) for any of those tokens the canvas can't already resolve, so an unthemed canvas still renders correctly; the result's `seededColors` / `seededTokens` list exactly which names got seeded. No stamp seeds `$danger` or the tint layer: they derive at render from the inks and the surface. A stamp that reads one of them seeds `$bg-surface` unless the canvas resolves a surface (`$bg-surface`, `$surface`, `$bg-primary` or `$background`), so an unthemed stamp's tints come out dark, like its seeded inks. Populate the placeholders with `batch_design` `U` ops, then `screenshot` to verify.

- **Page scaffolds** insert at the canvas root (refusing on a non-empty canvas unless `replace`), record provenance (`metadata.provenance`, including `purpose` — `"marketing"` or `"product"` — and, when the project has a `design_direction`, `direction`, its seed), and append to the **per-project build log** (which carries both) that feeds the `diversification` signal.
- **Component scaffolds** insert under `targetId` (default root), repeatably — every stamp re-keys its node IDs (`form-field-1-…`, `form-field-2-…`) and returns an `idMap` (template ID → live ID) for follow-up ops. Component stamps don't touch provenance or the build log: they don't shape the page.
- **The name resolves by the canvas's declared type.** An anatomy name stamps that anatomy's realisation for the type: `dashboard` on a mobile canvas stamps `dashboard-mobile`, and on a desktop-app canvas `dashboard-app`. A realisation name is used as is. A name with no realisation for the type is refused with the anatomies of the same kind that have one (`pricing` on a phone; a web-only component too, whose anatomy is its own name); `realisation` stamps another type's realisation anyway. Resolution reads the *declared* type (`canvas_create({ type: "mobile" })` or `canvas_set_type`): an undeclared canvas is web, whatever its width. The result names the `anatomy` and `surface` it stamped, and its `placeholders` include every copy field of its primitives, with `prop` the field's path (`title`, `subtitle`, `label`, `trailing.text`, `leading.initials`, `leading.label`, `items[0].label`); a `prop` is a path, not an op key: set a nested one by writing its whole object or array, siblings included (`U(id, { trailing: { text: "2h" } })` replaces `trailing`, so carry a `chevron` along; `items[0].label` means rewriting `items`). A stamp holding a primitive also seeds the colours the primitives read by default (`$text-primary`, `$text-secondary`, `$border`, and `$accent` / `$bg-surface` / `$danger` unless the canvas resolves `$primary` / `$surface` / `$error`), so `seededColors` can list names no node mentions. A scaffold node that names `$accent` or `$bg-surface` itself still seeds it, as every scaffold always has, so a hand-themed canvas should define both before stamping (the presets and `generate_design_system` do). A stamp holding a desktop-app primitive also seeds `$border-strong`, never `$accent-tint`.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `structure` | string | Structure name (use `list_structures`, e.g. `"marquee-hero"`, `"data-table"`) |
| `replace` | boolean? | Page scaffolds: if the root already has children, clear them before stamping. Default `false` (refuses on a non-empty canvas) |
| `targetId` | string? | Component scaffolds: node to stamp under (default `"document"`) |
| `realisation` | `"web"` \| `"mobile"` \| `"desktop-app"`? | Stamp the realisation for this type instead of the canvas's own (e.g. `"web"` for the web dashboard on a phone canvas, or a web-only component such as `toolbar` on a desktop-app canvas) |

### `canvas_import_html`

Import an HTML snippet (+ optional CSS) as an editable canvas — the reverse of `export`. The markup renders headlessly and a computed-style DOM walk maps it to the scene graph:

| Source | → Scene graph |
|--------|---------------|
| flex/block container | `frame` + `layout`/`gap`/`padding`/`alignItems`/`justifyContent`/`wrap` |
| `display: grid` | rows of proportional columns from the computed track template (`grid-column` spans honored — numeric spans win, else the box width decides); irregular templates degrade to a stack with a warning. Recorded in `report.layout` |
| centered content (`margin: auto`, `max-width`, flex-center) | the parent centers (`alignItems`) and the child keeps its real width — `max-width` becomes the fluid `width: "100%"` + `maxWidth` idiom. Recorded in `report.layout` |
| floats / inline-block / unmodeled multi-column CSS | **geometry clustering**: children's computed boxes group into row bands (≥50% vertical overlap, consistent column counts) → rows of proportional columns. Conservative by design — anything that looks multi-column but doesn't cluster consistently imports as an honest stack with a `stack-fallback` entry + warning |
| `<table>` / `<tr>` / `<td>`/`<th>` | a vertical frame of horizontal **row frames** with proportional percentage cell widths (from the computed boxes — colspan handled free); `thead`/`tbody` unwrap, `<caption>` becomes a text node, bottom borders become hairline divider frames. Recorded in `report.layout` |
| text run | `text` (size, weight, color, family, line-height, letter-spacing, transform, align) |
| `<img>` (absolute/data URL) | `image` |
| inline `<svg>` | `icon` when the path data matches a bundled Lucide/Material glyph; else `path` |
| checkbox / radio / `role="switch"` / `<select>` | the input-primitive node types, with live `checked`/selected state |
| background / border / radius / shadow / opacity / overflow | `fill` / `stroke`+`strokeWidth` / `cornerRadius` / `shadows` / `opacity` / `overflow` |

**Lossy by design.** Every import returns a `report` — counts, warnings (dropped background images, grid containers, truncations), unmatched icons/fonts — and that report is the contract; the goal is an *editable, honest* starting point, not a pixel-perfect clone. Single-child wrapper divs collapse, same-style text runs merge, invisible nodes drop (all tunable via `flatten`).

| Param | Type | Description |
|-------|------|-------------|
| `html` | string | The snippet to import |
| `css` | string? | CSS to apply — e.g. the compiled Tailwind stylesheet. A bare Tailwind snippet has no runtime, so classes render unstyled without this |
| `projectId` | string? | Project to create the canvas in (default project if omitted) |
| `name` | string? | Canvas name (default `"Imported HTML"`) |
| `selector` | string? | Import only the first match within the snippet |
| `width` | number? | Container width layouts resolve against (default 1440) |
| `flatten` | object? | `{ collapseWrappers, mergeTextRuns, dropInvisible, maxDepth }` |
| `tokenMatch` | object? | `{ source: "workspace" \| "designMd" \| "tailwind" \| "none", tolerance?, designMd? }` — snap concrete values back to `$token` refs (default: the target project's merged design system) |
| `tailwind` | object? | `{ theme: { name: value } }` — the project's `@theme` map; widens which class names map to `$tokens` |
| `verbose` | boolean? | Return `snapped` / `literals` / `scaleMatches` as full per-node lists. Default `false`: each comes grouped (`{ token, count, nodeIds }`, literals by `value`) with the first five node ids per group, and `report.summarized` is `true`. |

**Token re-mapping** makes the import a token-driven design instead of a pile of hex:

- **Tailwind intent first** — class names carry intent a computed value can't: `bg-surface` → `fill: "$surface"`, `gap-4` → `16`, `rounded-xl` → `12`, `text-sm font-semibold uppercase` → typography props. Custom utilities resolve via `tailwind.theme`; palette classes (`bg-red-500`) map to the **bundled v4 palette** as hex literals (generated from the official oklch values by Chrome itself — see `scripts/generate-tailwind-palette.ts`), so a bare snippet styles without compiled CSS; arbitrary values and unknowns fall through to computed styles. Geometry intent and palette literals only fill gaps the CSS didn't set; token-ref colors override computed literals.
- **Nearest-color snapping second** — remaining literal colors snap to the matched design system within `tolerance` (exact matches always; near-ties between two tokens are *reported and left literal*, never guessed). Spacing/radius/fontSize values that equal a scale token are reported under `report.scaleMatches`.
- Fonts seen in computed styles feed the font-by-name resolver, so the imported canvas renders in the same faces.

Returns `{ canvasId, rootId, report }` — `report.snapped` / `literals` / `scaleMatches` / `warnings` are the contract.

### `canvas_import_url`

Import a **live page** as an editable, token-mapped canvas — point at a running app and the screen becomes the design-of-record without redrawing. Same engine and token re-mapping as `canvas_import_html`, plus live-page controls:

| Param | Type | Description |
|-------|------|-------------|
| `url` | string | The page to import (http/https only) |
| `viewport` | object? | `{ width, height }` — the width layouts resolve against (default 1440×900) |
| `selector` | string? | Import one component instead of the whole page (default `body`) |
| `waitFor` | string \| number? | CSS selector to await, or a delay in ms — for client-rendered UI |
| `auth` | object? | `{ headers?, cookies? }` for gated pages — used in a **throwaway browser context**, never persisted to the canvas, provenance, or report |
| `projectId` / `name` / `flatten` / `tokenMatch` / `tailwind` / `verbose` | — | Same as `canvas_import_html` |

Relative image URLs resolve against the page; fonts seen in computed styles load through the font-by-name resolver so the canvas renders in the same faces. The source URL (never auth) is recorded in `metadata.provenance.importedFrom`.

### `canvas_sync_from_url`

Drift detection — the design-of-record as a **living contract**. Re-imports a live page *ephemerally* (no canvas created, nothing mutated) and pixel-diffs it against an existing canvas at the same viewport:

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | The canvas that is the design-of-record |
| `url` | string | The live page to compare (http/https) |
| `viewport` | object? | Compare size (defaults to the canvas root size) |
| `selector` / `waitFor` / `auth` | — | Same as `canvas_import_url` (auth in a throwaway context, never persisted) |

Returns the diff image (changed regions in red), `changePercent`, `changedPixels`/`totalPixels`, and the import report. Both sides render at scale 1, so the percentage is comparable run-to-run — an unchanged page diffs at ~0%.

**CI pattern** (a pattern, not a shipped feature — pixel thresholds are workload-specific): after deploy, call `canvas_sync_from_url` for each route ↔ canvas pair and fail the job when `changePercent` exceeds your threshold — design ↔ code divergence becomes a build failure instead of a surprise. For structural drift, the check below has a shipped CLI form, so you don't have to wire this pattern yourself.

Pixel-level only — it tells you *how much* changed, not *what*. For that, see `canvas_check_drift` below.

### `canvas_check_drift`

Structural drift detection — where `canvas_sync_from_url` answers *"how much does it **look** different"* (a pixel percentage), this answers *"**what** diverged"*, in words. Re-imports the live page ephemerally (no canvas created, nothing mutated) and compares normalized inventories of both trees — text runs, controls, table shapes; never styles or geometry:

| Finding kind | Meaning |
|---|---|
| `missing-in-page` | The canvas shows something the page doesn't have — a phantom column, a control that was never built |
| `missing-in-canvas` | The page grew something the canvas doesn't show |
| `control-mismatch` | e.g. *the canvas has a radio group ("Notification type"); the page has a select* |
| `table-mismatch` | Column/header divergence (row-count differences are info-only — data length isn't drift) |

Mostly-numeric texts are treated as data, not structure, so live figures don't false-flag; unmatched page text is reported as a count, never per-string noise. Takes the same params as `canvas_sync_from_url` (`canvasId`, `url`, `viewport`, `selector`, `waitFor`, `auth`). Returns `{ inSync, findings, counts, versionHash, verdict }` — `inSync` is true only with zero error/warning findings.

Run it when picking up a canvas that describes a shipped view — designing on a drifted canvas means faithfully restyling a fiction. On findings, reconcile deliberately: update the canvas, fix the implementation, or flag the difference — never silently annotate it away.

### CLI: `framesmith check-drift` / `framesmith verify`

The same two gate checks, runnable where they fail loudly — CI or a pre-commit hook, no MCP client involved:

```bash
npx framesmith verify kpi-revenue-driver-control --hash sha256r:3f9a1c7e5b2d8046
```

```bash
npx framesmith check-drift admin-stream-types --url https://staging.example.com/admin/stream_types
```

- **`verify <canvasIdOrName> --hash <sha256r:…>`** — exit `0` when the recorded hash still matches, `1` when the design changed since it was recorded, `2` on error. A missing `--hash` is exit `2` (an error, never a skip) — a gate must treat "never approved" as a failure, not as "approved and unchanged". A legacy `sha256:` hash is still checked (with the legacy algorithm) but prints `WARNING — …` to stderr (`--json` gains a `warning` field): it can't see inherited-token edits, so re-record it with the current `sha256r:` hash. Chrome-free and fast enough for a pre-commit hook.
- **`check-drift <canvasIdOrName> --url <url>`** — structural drift against the live page; exit `0` in sync / `1` drifted / `2` error. Needs Chrome. Extra flags: `--viewport WxH`, `--selector <css>`, `--wait-for <selector|ms>`.
- Shared: `--project-dir <dir>` (where the `.framesmith/` discovery walk starts, default cwd — in CI, point it at the checkout) and `--json` for machine-readable output. Canvases resolve by id or exact name; an ambiguous name is an error — a gate must never check the wrong canvas.
- Gated pages (auth headers/cookies) are the MCP tool's job — credentials don't belong in shell history.

`npx framesmith` with no arguments still starts the MCP server; only these exact subcommands (plus `help`, and the setup commands `install`, `uninstall`, `update` and `doctor`, see [Installation](#installation)) are intercepted.

### `canvas_version`

The falsifiable half of a design-approval gate: a stable **content hash** of the design itself (`sha256r:<16 hex>` over the node tree, the **whole resolved token set** the canvas inherits — workspace → project → canvas — components, and fonts). The token set is hashed whole, whether or not the canvas uses each token, so **any** edit to a workspace or project design system (including by hand in a bound repo's `.framesmith/workspace.json`, and including adding a token no screen uses yet) moves the hash of every canvas that inherits from it. The one exception is a token the canvas overrides itself: an inherited edit to it changes nothing in the resolved set, so that canvas's hash stays put. Deliberate: some tokens are read without being named on the canvas (the default body font, the control-colour fallback, the dark layer), so hashing only the tokens a canvas names could miss a real change. A sibling project's design system never affects this canvas. Metadata never moves it — feedback arriving or being resolved, critique stamps, and provenance changes all leave the hash unchanged — so an approval recorded against a hash survives everything except an actual design change. The hash is process- and machine-independent: the same checked-in repo canvas hashes identically everywhere.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to hash |
| `expectedHash` | string? | A previously recorded `versionHash` — the result gains `matches: true/false` |

Returns `{ canvasId, name, versionHash, lastModified, matches?, warning? }`. A recorded hash with the older `sha256:` prefix (which covered only the canvas's own tokens) is still checked with the legacy algorithm, and the result carries a `warning` that it can't see inherited-token edits — re-record it with the current `versionHash`. Record `{ canvasId, versionHash }` wherever your approvals live (a YAML file, a PR comment — the workflow is yours); check it later with `expectedHash`. `canvas_list` rows and `export` results carry the same `versionHash`.

### `import_design_md`

Import a [DESIGN.md](https://github.com/VoltAgent/awesome-design-md) file as a design system preset. Parses the Google Stitch format and extracts colors, typography, spacing, and border radius. It also extracts reusable component skeletons (`button`, `card`, `badge`) from the "Component Styling" section — `apply_preset` then makes them available as instanceable components on the canvas. After importing, use `apply_preset` to apply it to any canvas.

| Param | Type | Description |
|-------|------|-------------|
| `content` | string? | Raw DESIGN.md content (provide this OR `filePath`) |
| `filePath` | string? | Absolute path to a DESIGN.md file |
| `name` | string? | Override the preset name |

Compatible with the 55+ design systems in [awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (Stripe, Notion, Figma, Vercel, Linear, etc.).

**Accepted token formats.** Each category is read from a loosely-matched heading section (`Colors` / `Color Palette`, `Spacing`, `Border Radius` / `Radius`, `Typography`). Within a section, tokens may be written as a list item (`- name: value`), a 2-column table row (`| name | value |`), or a `name: value` / `**name** (\`value\`)` line — where value is a color (`#hex`, `rgba(...)`) for colors, `Npx` for spacing/radius, and `Npx` (optionally `/ weight`, e.g. `16px / 600`) for typography. Named spacing tokens (`md: 12px`) are honored verbatim; a scale is synthesized **only** when no named tokens are given and a `Base unit: Npx` is stated — otherwise nothing is fabricated. Radius accepts the scale names `sm`/`md`/`lg`/`xl`/`full`/`pill`.

### `screenshot_responsive`

Render a canvas at multiple viewport sizes. Defaults to mobile (390x844), tablet (768x1024), and desktop (1440x900).

The renderer emits `clamp()` for paddings ≥ 32px and font sizes ≥ 24px, so headlines and large spacing shrink proportionally at narrower viewports. Font sizes render as authored at the root's own width (a 33px title on a 390 phone artboard renders 33px; 1440 when the root has no numeric width) and shrink below it, to 60% at most (16px floor); paddings shrink against a 1440px design width. Smaller values stay static.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `breakpoints` | array? | `[{label, width, height}]` — custom breakpoints |
| `scale` | number? | Device scale (default 2) |
| `theme` | string? | `"dark"` renders the design system's dark token layer (`dark.colors`/`dark.elevation` overrides); default light — a no-op without a dark layer |

### `canvas_diff`

Compare two canvases visually. Returns a diff image with changed regions highlighted in red.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId1` | string | First canvas ID |
| `canvasId2` | string | Second canvas ID |
| `width` | number? | Viewport width (default: the first canvas's artboard width) |
| `height` | number? | Viewport height (default: the first canvas's artboard height) |
| `scale` | number? | Device scale (default 1) |

### `get_feedback` / `resolve_feedback`

Point-and-tell feedback: comments anchored to a specific node (or to the canvas as a whole), stored on the canvas at `metadata.feedback` — plain JSON that travels with the canvas and is git-diffable in bound repos. `get_feedback` returns open entries, each with the comment, the anchor `nodeId`, and a **node snapshot** (`{ type, name, text }`) captured at comment time, so the agent can act without extra lookups (a comment on a node inside a component instance anchors on the instance, so `nodeId` is always an id `batch_design` can address); `orphaned: true` marks a comment whose node no longer exists (it stays open — the concern usually applies to the node's replacement). Omit `canvasId` to sweep every canvas in the current context. `resolve_feedback` closes entries with an optional one-line note saying what changed. **Open feedback blocks presenting**, same as open inspector comments — `canvas_list` rows and `canvas_evaluate` results surface an `openFeedback` count (and `init` reports the workspace total) so waiting comments are visible at every checkpoint.

Comments are authored in the viewer: press **Comment** in the detail-page toolbar, click any element in the preview (a breadcrumb lets you re-scope from the exact element to its card, section, or the whole page), and type the note in the popover. The **Feedback** inspector tab lists open and resolved comments with click-to-highlight, and shows the agent's resolution note as a reply. Entries added any other way (hand-edited JSON, a teammate's `git pull`) reach the running server just the same.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string? (`get`) / string (`resolve`) | Canvas ID; omit on `get_feedback` to sweep the current context |
| `includeResolved` | boolean? | `get_feedback`: also return resolved entries (default false) |
| `feedbackIds` | string[] | `resolve_feedback`: entry ids (`fb-...`) to mark resolved |
| `note` | string? | `resolve_feedback`: reply shown next to the user's comment — what you changed |

`get_feedback` with `canvasId` returns `{ canvasId, openCount, entries }`; omitted, it sweeps and returns `{ canvasesWithFeedback, canvases: [{ canvasId, name, openCount, entries }] }` (only canvases that have feedback). `resolve_feedback` returns `{ resolved: string[], notFound: string[], openCount }` — unknown or already-resolved ids land in `notFound` instead of throwing.

### `canvas_set_genre`

Durably declare what a canvas *is* — writes the evaluation genre to `metadata.provenance.genre` without the token/component churn of `apply_preset`, so an already-styled canvas can be calibrated in one call. Genre and preset are separate fields: `apply_preset` never changes the genre, and a genre an older framesmith stored in the preset field moves to its own field on the first write. The stamp is what `canvas_evaluate` / `canvas_autofix` / the viewer's quality panel read when no explicit `genre` param is passed.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to stamp |
| `genre` | string \| null | Genre to stamp (`"data"`, `"commerce"`, `"material"`, …) — `null` clears the stamp |

Returns `{ canvasId, genre, canonical, previous, relaxes, presetRelaxes?, note?, versionHashUnchanged }` — `canonical` is the genre with its alias folded (`"dashboard"` → `"data"`, `"checkout"` → `"commerce"`, what evaluate reports); `relaxes` lists the cliché tells the stamp relaxes; `presetRelaxes` (`{ preset, relaxed }`) appears when the canvas's preset relaxes tells on its own (the material preset), which a genre clear doesn't remove; an unknown genre is stored but relaxes nothing, and the `note` says so immediately. Other provenance facts (structure, `importedFrom`) are preserved, and the stamp never moves the canvas's `versionHash` (the hash covers design content only) — recorded approvals stay valid.

### `canvas_set_facts`

Record the figures the **user** supplied for a canvas (prices, plan limits, a trial length from their brief), so the `honest-content` cliché tell stops flagging them as fabricated. A short text is cleared only when every figure in it (a money figure, a percentage, a multiplier, a large count) appears in a listed fact, compared without case or spaces: the fact `"$29/mo"` clears `"$29"`, but `"$29 · 10,000 studios"` still flags when `10,000` isn't listed. Only figures are cleared; a logo wall, a testimonial attribution or an "as seen in" claim still flags. List only what the user gave you. A figure you invented belongs in a labeled placeholder, not here.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to record the facts on |
| `facts` | string[] \| null | Figures the user supplied (up to 100, each up to 80 characters); replaces the stored list; `null` or `[]` clears it |

Returns `{ canvasId, facts, previous, versionHashUnchanged }`. The list lives in `metadata.facts`, so the `versionHash` never moves.

### `canvas_set_type`

Declare what medium an existing canvas is on. It can also set the canvas's `purpose` (`metadata.provenance.purpose`); with `purpose` alone the medium is left as is. The medium writes `metadata.surface` only: it never resizes the artboard and never writes the root's `safeArea`, because either would reflow what is already placed. For a new phone screen, `canvas_create({ type: "mobile" })` does all of it at once.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to declare |
| `type` | `"web"` \| `"mobile"` \| `"desktop-app"` \| null? | The medium; `null` clears the declaration (the canvas reads as undeclared web again); omit to leave it unchanged |
| `purpose` | `"marketing"` \| `"product"` \| null? | What the canvas is for (a landing or pricing page that sells, or a screen people operate); `null` clears it, and a canvas with none reads as `"product"`. `apply_structure` stamps it from the page structure. A label only: the direction step and its review apply whatever it says. Pass `type`, `purpose` or both. |
| `device` | string? | The type's profile: `"iphone-390"` (default) for `"mobile"`, `"window-1440"` (default) for `"desktop-app"`. Not valid with `"web"` or `null`. |

Returns `{ canvasId, type, device, source, previous, purpose?, previousPurpose?, artboard, hint?, variantsOutOfSync?, versionHashUnchanged }` (`purpose` and `previousPurpose` only when `purpose` was passed; `purpose` is the effective value, `"product"` after a clear). `previous` is the declaration it replaced (or `null`); `artboard` is the root's unchanged size. State variants keep the type they were created with, so `variantsOutOfSync` lists each variant (`{ state, canvasId, type }`) whose type now differs from the base's; declare those too. Clearing the type leaves the root, including any `safeArea`, as it is. On a mobile result whose root doesn't reserve both insets or has a size other than the device's, `hint` names the ops that finish the job: `U("document", { safeArea: { top: 47, bottom: 34 } })` and `U("document", { width: 390, height: 844 })`. On a desktop-app result whose root is narrower than 1024px, `hint` names `U("document", { width: 1440, height: 900 })`. Those ops change the root, so they move the `versionHash`; the declaration alone is metadata and doesn't. It changes the evaluate result's `surface` report and which rules run, so re-evaluate after it.

### `canvas_evaluate`

Auto-score a design against quality heuristics. Returns an overall score (0–100), per-category scores, per-node actionable issues, and a **`directive`** — a present/keep-working verdict. Designed for generator-evaluator loops: build with `batch_design`, score with `canvas_evaluate`, fix the issues targeting the returned `nodeId`s, repeat until the directive says `READY`.

The **`directive`** is the operating contract that keeps unfinished work off the user's screen. Readiness turns on **blocking findings, not the score**: it reads `READY TO PRESENT` when there are zero errors, zero warnings, **and** zero cliché tells (no `FRAGILE` stress verdict, and a passed direction review unless the user declared the project conventional, see below); otherwise `NOT READY` with what to resolve. (Cliché tells block even at info severity — they're the slop signal; pure advisories like "consider extracting components" are optional.) The score is always reported alongside the directive and remains the quality bar to aim for (**> 95**) — but it no longer withholds readiness on its own: once nothing blocking is left, a design at or below the bar still reads `READY`, and the directive says so explicitly, naming the advisory findings as the remaining lever. Resolve everything blocking and re-evaluate until it says `READY` before showing the design to the user.

Open point-and-tell comments block too: when the canvas has any, the result carries `openFeedback: n` and the directive stays blocking even at a READY score — the human's note outranks the heuristics. Read them with `get_feedback`, address each, close them with `resolve_feedback`.

A `FRAGILE` stress run blocks too. Once `canvas_stress` has recorded a verdict for the canvas, the result carries **`stress`**: `{ verdict, warnings, type, current }`, where `type` is the canvas type the run used and `current` says whether that run was on the canvas's present `versionHash` and type. A `FRAGILE` verdict keeps the directive `NOT READY` even with zero evaluate issues, until a full `CLEAN` run (all five perturbations) replaces it; a subset run can record `FRAGILE` but never clear it. When a `FRAGILE` run's `current` is false the directive tells you to re-run stress, naming whether an edit or a type change made it stale; the verdict still blocks. A stale `CLEAN` run only reads `current: false`. The verdict lives in server memory, so a restart forgets it. `canvas_evaluate` never runs stress itself.

Whenever the `cliche` category runs, the result also carries a **`genre`** field auditing the genre decision: `{ active, source, relaxed, notRelaxed, byPreset? }` — the genre in effect (canonical: a `"dashboard"` stamp reports `"data"`, a `"checkout"` one `"commerce"`), whether it came from the `genre` param or the canvas's provenance stamp, the tells relaxed, `notRelaxed` (`[{ tell, relaxedBy }]`) — tells still flagging that a *different* genre would relax — and `byPreset` (`{ preset, relaxed }`), present when the applied preset relaxed tells on its own (the material preset relaxes accent-hue and pure-black-white whatever the genre). A score pinned by tells listed in `notRelaxed` usually means the wrong genre was declared.

When the canvas's project has a `design_direction`, the result carries a **`directionReview`** field (in a project the user declared conventional it is `{ status: "conventional", gates: false, reason, recordedAt }` and nothing is reviewed): `{ status, gates, inheritedFrom?, direction: { seed, chosen, name }, checklist, recordedAt?, failed?, evidenceProblems? }`. The checklist has four questions built from the chosen candidate: `"first-screen"` (does the first viewport show its `firstScreen`?), `"signature"` (is its signature element present, and the strongest element?), `"world"` (would someone guess its `world` without being told?) and `"refused"` (is the look it refuses absent?). `status` is `"missing"`, `"stale"` (answered for an earlier `versionHash`, a new roll or another chosen candidate), `"passed"` or `"failed"` (with `failed` listing the ids and notes of failing answers and `evidenceProblems` what the check of the cited evidence found; both appear only while the status is `"failed"`). Answer from a screenshot at the canvas width (where the client can start a subagent, give it only the screenshot and the checklist) and record with `design_direction({ canvasId, review })`; recording never moves the `versionHash`. It gates every canvas (`gates: true`): the directive is READY only once the review has passed for the current version. A state variant inherits its base screen's review, for the base's current version: `inheritedFrom: { canvasId, name }` names the base, and a review recorded on the variant is refused. framesmith also checks one fact itself, as a `consistency` warning: a face the canvas renders that is not the direction's display or body face (system and mono faces are fine).

When the canvas lists supplied facts (`canvas_set_facts`) and the `cliche` category runs, the result carries a **`facts`** field: `{ listed, exempted: [{ nodeId, text }] }` — the list, and each text `honest-content` would have flagged that the list cleared, so a reviewer can check them against the brief.

Every result also carries a **`surface`** field: `{ type, device, source, rulesOn, rulesOff, conflicts }` — the canvas type (`"web"`, `"mobile"` or `"desktop-app"`), its profile (a phone or a window; `null` on web), whether the type was `"declared"` (by `canvas_create` or `canvas_set_type`) or is the `"default"` web of an undeclared canvas, and the rule ids the composed type, genre and preset rulesets turned on (`rulesOn`) and off (`rulesOff`). A rule both enabled and disabled stays on: it is listed in `rulesOn` and in `conflicts`. `canvas_autofix` returns the same field. Every finding from a rule carries its id in a **`rule`** field. On a web canvas `rulesOn` is `["desktop-app-artboard", "mobile-artboard"]`, the two base rules; a desktop-app canvas runs the desktop-app rules and turns `type-scale-ratio` off (see the `desktop-app-*` rows); a mobile canvas runs the whole mobile ruleset:

| Rule | Category | Severity | Fires on |
|---|---|---|---|
| `mobile-touch-target` | usability | error | A tap target below 44px: a control (its target extends to its row only when the row is a horizontal frame holding that one tappable), a `button` (`size: "sm"` is 32, `"xs"` 24), a `list-row`, each `tab-bar` tab and FAB, each `nav-bar` action, a `link` (`height: 44`), a `text-input` (`size: "lg"`), or a `modal`'s close button and actions or a `toast`'s action (`controlSize: "md"`; the defaults of 32 and 24 fail). A `link` or `text-input` beside a control means the control's row is not its own. Primitives are measured by their own box, disabled ones too; nodes inside an instance are judged as rendered and reported on the instance. |
| `mobile-tab-bar` | usability | warning | A `tab-bar` with fewer than 2 or more than 5 tabs (the FAB is not a tab), a tab with no label, or a bar not pinned to the bottom (a `position` override or any `y`). |
| `mobile-handbuilt-target` | usability | info | A frame shaped like a tap target (one icon, or an icon plus a label of up to three words) whose box is below 44px; rebuild it as a `button` if it is tappable. |
| `mobile-safe-area` | usability | warning | Content under the 47px status-bar or 34px home-indicator inset, or left under a pinned bar. With the root's `safeArea` or pinned chrome the renderer reserves the insets, so fast mode checks positioned content (`absolute`, `fixed`, `sticky` at its stuck `y`) and pinned bars: the scroll's end (or start) must clear a bar you pinned, and the finding names the spacer height to add to your content frame. Without `safeArea`, the first and last content must clear the insets. Padding of 32px or more scales down on a phone, so clear an inset with a spacer frame. A `sheet`'s content is never judged. Detailed mode checks rendered positions and is authoritative. |
| `mobile-type-floor` | typography | warning | Text below 11px, `$body` below 16px, or prose of five or more words below 13px (copy of twelve or more words at 13–15px is an info). |
| `mobile-one-column` | usability | info | Prose set side by side in a horizontal or grid frame: two or more children each holding eight or more words. |
| `mobile-artboard` | structure | warning / info | Runs on every type. A mobile canvas 500px or wider warns, and any other size than the device's is an info. An undeclared canvas narrower than 500px warns until `canvas_set_type` declares it; one declared `web` gets an info. |
| `desktop-app-artboard` | structure | warning / info | Runs on every type. Warns on a desktop-app canvas narrower than 1024px, the narrowest window the desktop-app layouts are built for. Also warns on a canvas that holds a desktop-app primitive (`nav-item`, `tabs`, `tree-row`, `menu-row`, `property-row`) and was never declared, or is declared `mobile`; one declared `web` gets an info. An undeclared canvas holding an overlay (`tooltip`, `popover`, `menu`, `modal`, `toast`, `drawer`) warns too; declared web or mobile, overlays alone raise nothing. Primitives inside an instance count. |
| `type-scale-ratio` | typography | warning | On by default: adjacent font sizes stepping by a ratio below 1.1 or above 2.0 (pinned typography tokens skip it). The desktop-app ruleset turns it off, since dense apps step 12 / 13 / 14 on purpose; it then appears in `rulesOff`, and `desktop-app-type-ladder` judges the sizes instead. |
| `unknown-token` | structure | warning | On by default, on every type: a `$ref` no token defines, of the wrong kind for its prop, on a prop that takes no token, defined only in the dark layer, or defined as another ref. −10 structure score each. A ruleset may turn it off (it would then appear in `rulesOff`); none does. See [Unknown tokens](docs/GUIDELINES.md#unknown-tokens). |
| `desktop-app-target` | usability | warning / error | Desktop-app only: the 24px floor (the `usability` row under Categories below), under its rule id. Fast mode warns on a target under 24px in either dimension; detailed mode errors when its 24px circle reaches a neighbour. An unlabelled `link` with no width (or `"auto"`) is measured at its glyphs (14px wide, 30 with `external`), on web too. |
| `desktop-app-handbuilt-target` | usability | info | Desktop-app only: a frame below 32px holding one icon, an icon plus a label of up to three words, or (bordered and padded) one such label alone, the shape an imported text button takes. Frames inside a clickable primitive or a `property-row` are never counted. Rebuild it as a `button` or `link` if it is clickable. |
| `desktop-app-icon-label` | usability | warning | Desktop-app only: an icon-only `button` or `link` with no `ariaLabel`, or a `collapsed` `nav-item` with a blank `label`. |
| `desktop-app-current` | usability | warning / info | Desktop-app only: in one pane (a frame with `overflow: "auto"`, a `modal`, a `drawer`, or the root; each node belongs to its nearest), two active `nav-item`s at one depth, or two or more with none active (give each navigation region its own scrolling pane); a `tabs` node with no active tab or more than one; two active `tree-row`s under one parent. A tree with a current row that nests past two levels is an info. |
| `desktop-app-type-ladder` | typography | warning | Desktop-app only, replacing `type-scale-ratio`: adjacent sizes a < b step by at most 4px while a ≤ 16, else by a ratio of 1.1 to 2.5 (pinned token pairs skip). Also text below 11px, prose of five or more words below 12px, and a `$body` text below 13px. |
| `desktop-app-row-rhythm` | consistency | warning / info | Desktop-app only, on detected tables: a header row more than 1px off the one-line body rows warns; a body row off its siblings is an info (title-over-subtitle rows compared only with each other); detailed mode adds a cell off its column's left edge as an info. Fast mode reads authored heights only. |
| `desktop-app-truncation` | usability | warning / info | Desktop-app only: a truncating column header warns; a hand-built ellipsis with no `title` is an info. Detailed mode: a `tabs` node whose every label is cut warns, and an ellipsis leaving fewer than four characters is an info. |
| `desktop-app-primary-count` | structure | info | Desktop-app only: two or more primary `button`s in one pane (any variant but `secondary`, `ghost` or `destructive` renders filled, so it counts; no variant included). A modal's `actions` with `variant: "primary"` count in the modal's pane. Primaries inside three or more same-shaped sibling frames, such as a card grid, don't count. |
| `desktop-app-overlay` | usability | warning / info | Desktop-app only: warns on a second `modal`; a `tooltip` with children; inside a modal, a table of more than ten body rows or a frame with `overflow: "auto"` that renders wider than the modal or scrolls sideways; an overlay that leaves the viewport (the root's size, else the window's; a modal wider than the viewport less 32px in both modes, in fast mode a popover or menu with numeric `x`/`y`/`width`/`height` and a placed modal's sides, in detailed mode every rendered overlay); a `popover` or `menu` on a canvas with a modal or a scrimmed drawer, which renders under the scrim. Infos: a second `toast`, a `danger` toast, an `anchor` naming no node or nothing clickable. |
| `desktop-app-focus-visible` | color | error / info | Desktop-app only, in each theme: a focus ring (`$focus-ring`, else `$accent`) below 3:1 against the pixels it covers unfocused (the backdrop behind the target; a tab's own fill for its inset ring). One error per ring and backdrop, with `nodeIds` and `count`; a target whose backdrop or ring cannot be read is listed in one info. Disabled targets are skipped. |
| `desktop-app-state-contrast` | color | warning | Desktop-app only, in each theme: an active `nav-item`'s or `tree-row`'s 2px bar, or an active line tab's underline, below 3:1 against its active fill, at rest or in hover. A contained tab draws no mark and is not measured. |
| `desktop-app-boundary` | color | warning | Desktop-app only, in each theme: a `text-input` or `select` border, an unchecked `checkbox` or `radio` outline, or an unchecked `toggle` track below 3:1 against what is behind it. A border that draws nothing (`transparent`, an unresolved token) counts as invisible; a field whose own fill clears 3:1 passes. `$border-strong` clears it on `bg-primary` and `bg-surface`. Not measured: a disabled control, a gradient or unreadable backdrop or colour. |
| `desktop-app-disabled` | color | info | Desktop-app only, when the `state` tokens set the disabled opacities: targets whose disabled content would draw within 1.1:1 of their enabled content. On every type, text inside a disabled clickable primitive is exempt from the text-contrast error. |

Repeated findings fold in this result: three or more warnings or infos with the same severity, category, rule (or tell) and theme come back as one entry when they also share their message — on its shape for members that carry a fix (each fix op holds its node's specifics), word for word apart from quoted node text for members without one. The entry keeps the first one's message and adds `nodeIds` (distinct), `count` and, when they had fixes, `fixes: [{ nodeId, op }]`. Errors never fold, and `canvas_autofix` works from the unfolded list.

Every check reads the canvas as it renders: each component instance is expanded into its component, with the instance's props and overrides applied, and the design system is resolved inside it. A finding on a node inside an instance reports the instance in `nodeId` (the stored node, fixed in the component or with an override). It reports the inner node in `innerNodeId`, as `"<instanceId>/<childId>"`, the id `snapshot_layout` and `canvas_stress` give it. Its message names the component, and it carries no `fix`, since `batch_design` cannot address an expanded id.

Whenever the `coverage` category runs on a **base** canvas, the result also carries a **`coverage`** field: `{ dataBearing, states, missing }` — whether the screen carries data-bearing content, which state variants (`canvas_add_variant`) already exist, and which demanded states are missing. It's absent on variant canvases (a variant *is* a designed state, so it doesn't demand states of itself).

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID to evaluate |
| `mode` | `"fast"` \| `"detailed"` \| `"llm"` | `"fast"` = JSON-tree analysis only (<100ms). `"detailed"` adds Puppeteer-based pixel-level overlap checks, laid out at the canvas's artboard size in the design system's own fonts, as `screenshot` and `canvas_stress` render them (a face that cannot load falls back, and the result then carries a `Font warnings` item). `"llm"` runs fast-mode heuristics plus a vision-model critique (one model call, on your API key or the plan you already have: see [Choosing who does the critique](#choosing-who-does-the-critique)). Default `"fast"`. |
| `categories` | string[]? | Subset of `spacing`, `color`, `typography`, `structure`, `consistency`, `cliche`, `coverage`, `usability`. Defaults to all. |
| `genre` | string? | Style that relaxes specific `cliche` gates — `"material"` allows purple and white elevated surfaces; `"data"` (alias `"dashboard"`) allows realistic figures on a screen whose numbers are the user's own data (dashboards, activity, finance, fitness, logistics); `"commerce"` (alias `"checkout"`) allows the money on a transactional screen — cart, checkout, order confirmation, billing history. Defaults to the canvas's stored genre (`canvas_set_genre` stamps it durably, no token churn; `apply_preset` never changes it). Replaces only the genre: a material-preset canvas keeps the material relaxation. Pick by what the screen is *for* (read screens with the user's own figures → `data`; a screen you complete a purchase on → `commerce`; the Material style → `material` (an editor or admin console is type `"desktop-app"`, not a genre); a pricing page is marketing and gets none of them), not what it contains — the result's `genre` field audits the choice. |
| `floor` | number? | llm mode only: per-axis rubric floor 1–5 (default 3 / `FRAMESMITH_CRITIQUE_FLOOR`) |
| `provider` | string? | llm mode only: who judges this one call (default: [your setup](#choosing-who-does-the-critique)) |

**Categories and what they check**

| Category | Weight | Checks |
|----------|--------|--------|
| `spacing` | 20 | Off-scale padding/gap values (`gap: 0`, a flush stack, is never flagged), plus spacing variety measured against the canvas's **declared** scale (`set_variables`/`generate_scale` spacing tokens) — only values *not* on that scale count toward sprawl, so a design built entirely from its own multi-step scale (framesmith's generated scale ships nine: `space-3xs`…`space-3xl`) isn't penalized for using it. No declared scale falls back to the old total-unique-values count, with a suggestion to declare one |
| `color` | 25 | WCAG AA contrast ratios for text against nearest background — checked in BOTH themes when a `dark` token layer exists (dark-run issues carry `theme: "dark"`, score takes the worse theme, and dark failures point at the dark layer instead of carrying a literal fix). WCAG-passing pairs that are perceptually weak by **APCA** get an info advisory (Lc vs ~75 body / ~60 large) — APCA is a candidate method, not a standard; it never blocks. On a desktop-app canvas it also carries the four element-state rules (`desktop-app-focus-visible`, `desktop-app-state-contrast`, `desktop-app-boundary`, `desktop-app-disabled`; see the rules table above), each judged in both themes. Text inside a disabled clickable primitive is exempt, on every type |
| `typography` | 20 | Type-scale ratios (1.1–2.0; adjacent sizes both declared as typography tokens are pinned and skip the check), font-family count, weight variation — plus score-neutral craft advisories: measure (prose past ~75 characters per line; warning past 90), tracking (display text ≥28px without negative letter-spacing, autofixable), and tabular numerals (numeric table columns without `tabularNums`, autofixable) On a mobile canvas `mobile-type-floor` adds −10 per warning. |
| `structure` | 15 | Tree depth, naming coverage, design-token usage % (string style props that are a `$ref` the canvas's own or inherited tokens define; a misspelt ref counts as a literal, copy props are skipped), component reuse, unknown icon names (an icon node, or a mobile primitive's icon prop — `button.icon`, `leading.icon`, nav-bar `trailing[].icon`, `tab-bar` `items[].icon` (required) and `fab.icon` — that resolves in neither set renders an empty slot: a directive-blocking warning, −10 structure score each; autofixable for icon nodes and `button.icon` when one spelling resolves), and `unknown-token` (a `$ref` no token defines, of the wrong kind for its prop, on a prop that takes no token, or defined only in the dark layer: a directive-blocking warning, −10 each; autofixable when one defined name is closest, see [GUIDELINES](docs/GUIDELINES.md#unknown-tokens)). `mobile-artboard` adds −10 per warning, on every type. |
| `consistency` | 20 | Frames missing `layout`, sibling overlap (detailed mode; positioned siblings that content scrolls under — absolute, sticky, pinned chrome, a sheet, a bar pinned to the bottom — are exempt, while a bar pinned to the top still counts) — plus score-neutral advisories: **token detachment** (a literal `fill`/`stroke`/`color`/`cornerRadius` that exactly equals a token's value flags with a mechanical `$ref` autofix; ambiguous matches list candidates and never guess) and **ad-hoc motion** (3+ distinct duration/easing combos with no motion tokens declared) |
| `cliche` | 15 | Machine-made tells: default purple/indigo accent, gradient/glow overuse, fake browser/OS chrome (traffic-light dots), the hanging eyebrow-beside-heading header, the default look (`default-look`: a cream ground + a serif display face, whatever the accent, unless the project's direction pins it) and no design direction (`no-direction`) — both on every canvas, neither in a project the user declared conventional; `default-look` stays silent when the chosen candidate pins that look, and an unreadable `directions.json` is named in the `no-direction` message — fabricated metrics/testimonials/logos (figures the user supplied are exempt: see `canvas_set_facts`), eyebrow rhythm (an eyebrow above nearly every section), slop copy (stock AI phrasing — filler verbs, scroll cues, placeholder names, hype labels), radius consistency (too many distinct corner radii), pure black/white (`#000000` ink / `#ffffff` page vs off-black/off-white), accent consistency (multiple competing accent hues — the `$success`/`$warning`/`$danger` status vocabulary is exempt when referenced as tokens, since those are semantics rather than a second accent; the same hues as literals still count). Each issue carries a `tell` discriminator. Tells are warning or info severity, but **every tell blocks the directive**, whatever its severity (see the `directive` above). Relaxable per `genre` (except `default-look` and `no-direction`, which no genre relaxes). The tells know dashboard vocabulary: a violet reached only through a `$chart-*` or `$*-tint` token doesn't count as the default-purple tell (a literal violet, or one through any other token, still does), a gradient reached through a `$token` doesn't count toward gradient overuse, thin rounded sparkline bars aren't mistaken for traffic-light dots (fake-chrome now requires a near-square shape), and an uppercase label sitting beside a large tabular figure reads as a KPI-card metric, not an eyebrow. It also knows retail copy: a numeral bound to a unit noun by a tight hyphen (`"30-day returns"`, `"2-year warranty"`, `"24/7 support"`) is a compound modifier, not a numbered section eyebrow. |
| `coverage` | 10 | State coverage on **base** canvases with data-bearing content: a detected table demands designed `empty` + `loading` variants, a form (3+ input controls, `text-input` included) demands `error` — each missing state is a directive-blocking warning whose suggestion names the `canvas_add_variant` + scaffold path. Variant canvases and non-data screens get no findings. Table detection needs three matching horizontal rows to read as data (two stacked rows are treated as a layout, e.g. a topbar over a greeting); an import-named `Table` frame keeps the looser two-row shape. A list whose every row leads with an icon, a dot or a small image (a sidebar of projects) is navigation and never reads as a table, on every type. Nor does a list of two plain texts per row with no header row and no figures (a menu, a set of terms). On a **`loading`** variant itself, a warning fires per data surface (a detected table, or a frame with 2+ large tabular/numeric texts) that still shows live values while a sibling region is skeletoned — "Loading state is half-designed" — naming the region and suggesting the matching skeleton scaffold. The result's `coverage` field reports `{ dataBearing, states, missing }`. |
| `usability` | 20 | The mechanical UX floors beyond contrast. On web and desktop-app canvases every pointer target (the four controls and the clickable primitives: `button`, `list-row`, `tab-bar` tabs, `nav-bar` actions, `link`, `text-input`, `nav-item`, each tab of a `tabs`, `tree-row`, `menu-row`; see [Desktop-app primitives](#desktop-app-primitives)) meets the **24px floor** (WCAG 2.5.8) or its **spacing exception**, a smaller target with nothing else inside a 24px circle around it: detailed mode runs that test and makes a failure an **error**, fast mode **warns** on any target below 24 and names detailed mode — the effective target counts a lone control's padded row, so a well-padded settings row passes while two small controls sharing a row are measured bare; phone-width web artboards additionally get a 44px touch-first info, and a canvas declared `mobile` makes 44px an error instead (`mobile-touch-target`, see the mobile ruleset above), which also measures `link`, `text-input` and the overlay controls. A control with **no text label** in its row or group is a warning (selects carry their own value text). **Vague action copy** — "Click here", "Learn more", "Read more", or "Submit" as the exact label — is an info: name the action. Controls also render with accent-derived `:focus-visible` rings in the live viewer; screenshots stay byte-identical (nothing is focused in a static capture). |

The weights are relative, not points out of 100. Each category scores 0–100, and `overallScore` is their weighted mean: the sum of score × weight over the categories that ran, divided by the sum of their weights.

**Return shape**

```json
{
  "overallScore": 87,
  "categories": [{ "name": "spacing", "score": 90, "issueCount": 1, "weight": 20 }],
  "issues": [
    {
      "category": "color",
      "severity": "error",
      "nodeId": "abc123",
      "message": "Text \"Sign In\" has contrast ratio 2.8:1 against #1a1a2e. WCAG AA requires 4.5:1.",
      "suggestion": "Increase contrast by darkening/lightening the text or background."
    }
  ],
  "summary": "Overall quality: Good (87/100). Strongest: spacing (90/100). Weakest: color (75/100)...",
  "stats": { "totalNodes": 14, "textNodes": 5, "frameNodes": 8, "maxDepth": 4, "tokenUsagePercent": 61, "componentReusePercent": 0 },
  "mode": "fast",
  "surface": { "type": "web", "device": null, "source": "default", "rulesOn": ["desktop-app-artboard", "mobile-artboard"], "rulesOff": [], "conflicts": [] },
  "genre": { "active": null, "source": null, "relaxed": [], "notRelaxed": [{ "tell": "accent-hue", "relaxedBy": ["material"] }] },
  "coverage": { "dataBearing": true, "states": [], "missing": ["empty", "loading"] },
  "directive": "NOT READY — 87/100 with 1 issue(s) to resolve. Fix them now: canvas_autofix for the mechanical subset, batch_design for the rest (cliché tells included), then re-run canvas_evaluate. Repeat until there are zero warnings and zero cliché tells. Do NOT show this design to the user yet."
}
```

An issue produced by a ruleset rule also carries `rule` (its id, e.g. `"mobile-touch-target"`). An issue on a node inside a component instance has `nodeId` set to the instance and also carries `innerNodeId` (the expanded id, `"<instanceId>/<childId>"`) and no `fix`; its message names the component.

**With `mode: "llm"`**, the vision model scores a **fixed rubric** — five axes, each 1–5 with a rationale — instead of one opaque number. The verdict is stamped on the canvas (`metadata.critique`) and the per-project build log so quality is auditable over time. Add `floor` (1–5, default 3, or `FRAMESMITH_CRITIQUE_FLOOR`) to set the per-axis threshold that trips `needsRevision`. **Without a provider, the call doesn't fail** — the full heuristic result still returns with an `llmNote` saying what is missing or which installed CLIs you could use, and the heuristic directive alone decides whether the design is ready. A provider that is set up but fails (logged out, over quota, too slow) does return an error, with its reason and without the heuristic result; `project_evaluate` puts it in `flowNote` and keeps the rest.

**The critique never gates presenting.** The heuristic `directive` is the only presentation gate. When a provider is configured, the critique loop is the standard last step: judge, run `canvas_revise` on the failing axes, and re-judge. If `canvas_revise` stops (`max-iterations` or `no-improvement`) and `needsRevision` is still `true`, present the design anyway and tell the user which axes still fail. A judge the agent can't satisfy by improving the design would strand it, and a model verdict varies from run to run.

```json
{
  "llmCritique": {
    "provider": "anthropic",
    "model": "claude-sonnet-4-6",
    "rubric": {
      "hierarchy":   { "score": 4, "rationale": "clear primary metric, secondary stats recede" },
      "execution":   { "score": 4, "rationale": "tidy alignment and consistent spacing" },
      "specificity": { "score": 3, "rationale": "reads a touch generic for a dashboard" },
      "restraint":   { "score": 5, "rationale": "flat surfaces, no gratuitous effects" },
      "variety":     { "score": 2, "rationale": "the default centered three-card row" }
    },
    "score": 72,
    "summary": "Clean, restrained dashboard; layout is conventional.",
    "suggestions": ["break the symmetric three-card row with an asymmetric feature tile"],
    "needsRevision": true,
    "failingAxes": [{ "axis": "variety", "score": 2, "rationale": "the default centered three-card row" }]
  }
}
```

Axes: **hierarchy** (focal order), **execution** (craft — alignment/spacing/contrast), **specificity** (designed-for-purpose vs generic), **restraint** (no overdone effects — the LLM sibling of the `cliche` category), **variety** (avoids same-shape sameness). `score` is **derived**: `round(mean(axisScores) / 5 * 100)`. To close the loop automatically, see `canvas_revise`.

Who judges: see [Choosing who does the critique](#choosing-who-does-the-critique). The verdict's `provider` and `model` say who it was; scores from different models are not comparable.

**Example generator-evaluator loop**

```
batch_design({ canvasId, operations: "..." })
const r = canvas_evaluate({ canvasId, mode: "fast" })
// r.issues[].nodeId points to exactly what to fix
batch_design({ canvasId, operations: `U("${r.issues[0].nodeId}", { color: "#ffffff" })` })
canvas_evaluate({ canvasId })  // re-score
```

Issues that have a mechanical fix come back with an extra `fix: { op, rationale }` field — see `canvas_autofix` below.

### `canvas_autofix`

Runs `canvas_evaluate` in fast mode and returns just the subset of issues with a mechanically derived fix — no judgement calls. By default it proposes: each fix carries a ready-to-paste `batch_design` Update op string. With `apply: true` it writes the fixes in the same call and reports applied/failed per op. Closes the generator-evaluator loop without a second AI hop.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to autofix |
| `categories` | string[]? | Restrict to fixes from these categories (default: all) |
| `genre` | string? | Style that relaxes specific `cliche` gates — `"material"` allows purple and white elevated surfaces; `"data"` (alias `"dashboard"`) allows realistic figures on a screen whose numbers are the user's own data (dashboards, activity, finance, fitness, logistics); `"commerce"` (alias `"checkout"`) allows the money on a transactional screen — cart, checkout, order confirmation, billing history. Defaults to the canvas's stored genre (`canvas_set_genre` stamps it durably, no token churn; `apply_preset` never changes it). Replaces only the genre: a material-preset canvas keeps the material relaxation. |
| `apply` | bool? | Write the fixes to the canvas in this call (default `false`: propose only) |

**What gets auto-fixed**

- **Spacing** — off-scale `gap` or scalar `padding` snaps to the nearest scale value; array `padding` gets one fix per node that writes the complete snapped array (e.g. `[9, 0, 9, 18]` → `[8, 0, 8, 16]`).
- **Consistency** — frames with multiple children but no `layout` get `layout: "vertical"`; a literal `fill`/`stroke`/`color`/`cornerRadius` that exactly equals a single token's value gets re-pointed to `$token` (a value shared by multiple tokens is reported with candidates but never auto-fixed — no guessing).
- **Color** — recoverable WCAG contrast failures get `color: "#000000"` or `"#FFFFFF"`, whichever wins against the resolved background. Failures so bad that neither black nor white meets the threshold are not auto-fixed (the background also needs to change).
- **Cliché** — a *known-default* purple/indigo accent (`#6366f1` and friends) written literally on a node swaps to a neutral accent; a dedicated fake-chrome strip (a row that is just traffic-light dots) gets a `D(...)` delete; pure-black ink (`#000000` text/icon/stroke) softens to off-black. Taste-dependent tells (gradient/glow overuse, the hanging header, fabricated copy, eyebrow rhythm, slop copy, mixed radius systems, competing accents, and `default-look` and `no-direction`) are reported by `canvas_evaluate` with a suggestion but carry **no** auto-fix op.
- **Structure** — an unknown icon name with exactly one spelling that resolves (hyphen ↔ underscore, or a missing `material:` prefix; if several resolve, the one matching the icon set the rest of the canvas uses) is rewritten via `U(id, { icon: "<name>" })`. Icons inside component definitions are flagged but carry no fix op — edit the component. A name with no resolving spelling is reported with a suggestion only. A misspelt `$token` (`unknown-token`) whose nearest defined name is the only one within two edits, and not another rung of a size ladder, is renamed via `U(id, { gap: "$space-md" })` when the ref is the node's own (a `padding` array or border object is rewritten whole); a wrong-kind token, a ref inside a component or override, and a typo near several names get a suggestion only.
- **Coverage** — missing state variants (empty/loading/error) have no mechanical fix either — designing a state is a judgment call. `canvas_evaluate` reports the gap with a suggestion naming the `canvas_add_variant` + scaffold path.

**Return shape**

```json
{
  "totalIssues": 18,
  "fixableCount": 5,
  "fixes": [
    {
      "nodeId": "abc123",
      "category": "color",
      "op": "U(\"abc123\", { color: \"#000000\" })",
      "rationale": "Switch text color to #000000 for WCAG AA contrast against #F8FAFC",
      "message": "Text \"Sign In\" has contrast ratio 2.8:1 against #F8FAFC. WCAG AA requires 4.5:1."
    }
  ]
}
```

Apply the ops by joining them with newlines and passing to `batch_design`, then re-evaluate.

### `canvas_stress`

Content stress test — does the design survive real data? Re-renders the canvas under hostile-but-realistic content perturbations and reports exactly what broke, by node id. Never mutates the canvas. The verdict is remembered for `canvas_evaluate`, with the canvas type it ran under: any run with warnings records `FRAGILE` (its directive then stays `NOT READY`), and only a run of the full default set records `CLEAN`, so a passing subset never clears an earlier `FRAGILE`. On a `mobile` canvas `long-text` leaves strings of three characters or fewer alone (monograms, short labels), and the tab and nav-bar action labels (fixed vocabulary; `i18n` still lengthens them). The mobile primitives' own copy is perturbed (`button` label, `list-row` title / subtitle / trailing text, `nav-bar` title and actions, `tab-bar` labels), and a label hitting its designed ellipsis reports an *info*.

| Perturbation | What it does |
|---|---|
| `long-text` | Non-data text ×2.2 plus one long unbroken token (the wrap-breaker) |
| `i18n` | Text ×1.4 — the German/Finnish expansion rule |
| `big-numbers` | Data-like text to its widest realistic form: `9` → `999+`, `$1.5M` → `$1,520,847.33`; also a `nav-item`'s and a tab's `count` (numbers included; `42` or `1.2K` → `999+`, a word such as `New` untouched), which only this perturbation touches |
| `empty` | Detected tables lose their data rows (and runs of two or more consecutive `list-row`s are emptied; on a desktop-app canvas also runs of `nav-item`, `tree-row`, `menu-row` or `property-row`, and card grids) |
| `many` | Data rows ×3 (and `list-row` runs ×3; on a desktop-app canvas also runs of `nav-item`, `tree-row`, `menu-row` or `property-row`, and card grids, a grid of three or more same-shaped children). Copies drop `active`, so a tripled list keeps one current row |

Finding kinds: `clip` (content cut off — *info* when a designed `text-overflow: ellipsis` is doing its job, or when it's a primitive's label hitting its designed ellipsis, or a root with an authored `overflow` clipping or scrolling inside itself; the vertical overflow of a sheet, a `drawer`, or any frame, `popover` or `menu` with `overflow: "auto"` (an app pane, a popover whose body scrolls) scrolls and is never a clip, while its horizontal overflow still is; *warning* otherwise), `overflow-x` (a node escapes its parent box or the canvas), `layout-shift` (an **untouched** node ballooning — perturbed nodes, their ancestors, and a stretch sibling that merely follows a legitimately growing parent are exempt). Only **new** breakage counts: anything already clipping at baseline is the design's standing state. Tables are found with the same inventory drift and coverage use; component instances are expanded first, and a finding on a node inside one names it by its expanded id, `"<instanceId>/<childId>"` (the id `snapshot_layout` uses; edit the component or override the child on the instance).

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to stress |
| `perturbations` | string[]? | Subset of the five (default: all) |
| `screenshots` | bool? | Attach a render of each perturbation that produced warnings |

Returns `{ canvasId, versionHash, perturbations: [{ name, touchedCount, findings } | { name, skipped }], counts, verdict }` — `CLEAN` only with zero warnings. Fix findings with fluid widths, `minWidth` or `minHeight` floors, and wrapping (see [Width strategies](docs/GUIDELINES.md#width-strategies) in the authoring guidelines), then re-run. Chrome required (~1 render per perturbation).

### `project_evaluate`

The set-level review no single canvas can give: per-screen score summaries plus checks that only exist **across** screens. Run it when a multi-screen module feels done.

| Finding kind | What it catches |
|---|---|
| `radius-drift` | A screen whose corner-radius set shares nothing with the project's common scale |
| `accent-drift` | An accent hue more than 30° from the project's dominant one |
| `token-adoption` | A screen styling by hand while the rest of the project references tokens |
| `copied-chrome` | The same substantial top-level shape hand-copied on 2+ screens instead of component instances — named with the `create_component` + `copy_nodes` fix path |
| `state-coverage` | The aggregated missing empty/loading/error table across screens |

| Param | Type | Description |
|-------|------|-------------|
| `projectId` | string | The project whose screens to roll up |
| `canvasIds` | string[]? | Restrict to specific canvases (e.g. one flow); default: every non-variant canvas |
| `mode` | string? | `"fast"` (default — heuristic roll-up, no Chrome, no model) or `"llm"` — adds the **flow critique** |
| `provider` | string? | llm mode only: who judges this one call (default: [your setup](#choosing-who-does-the-critique)) |

Returns `{ canvases: [{ canvasId, name, score, blocking, states, missingStates, tokenUsagePercent }], findings, counts, verdict }`. **Advisory, not a gate**: only the per-canvas directives block presenting — this reviews coherence and points at fixes. Every finding names its evidence (which canvases, which values). Variants are excluded from the rows and feed their base's states column. The default mode is Chrome-free and needs no API key.

**`mode: "llm"` — the flow critique.** Up to 8 screens are rendered and judged *together* (one multi-image call) against a fixed flow rubric — `navigation-consistency`, `terminology-consistency`, `state-visibility`, `hierarchy-consistency` — each 1–5 with a rationale, plus per-screen notes naming the canvas (notes naming unknown screens are dropped in parsing; anchoring stays honest). Screens past the cap are listed in `flowSkipped` — pass `canvasIds` to pick the flow yourself; nothing is silently dropped. Needs Chrome and a [provider](#choosing-who-does-the-critique); **without one the full heuristic roll-up still returns, with a `flowNote` instead of an error** — same contract as `canvas_evaluate`'s llm mode.

### `canvas_revise`

Closes the critique loop. Judges the canvas against the rubric; if any axis is below the floor, asks an LLM for targeted `batch_design` ops that raise the failing axes, applies them, re-renders, and re-judges — up to `maxIterations` passes. **Mutates the canvas.** Opt-in and bounded; it never runs implicitly.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas to revise |
| `maxIterations` | number? | Revise passes, 1–3 (default 1) |
| `floor` | number? | Per-axis rubric floor 1–5 (default 3 / `FRAMESMITH_CRITIQUE_FLOOR`) |
| `provider` | string? | Who judges and revises in this call (default: [your setup](#choosing-who-does-the-critique)) |

**Loop & safety**

- Each pass: render → judge → if `needsRevision`, revise the failing axes → apply (validated through `batch_design`) → re-render → re-judge.
- **Stops** when the canvas passes (`passed`), at the cap (`max-iterations`), when a pass doesn't improve the overall (`no-improvement` — the regressing edit is **dropped**), when the reviser returns nothing (`no-ops`) or its call fails (`reviser-error`), or when an op fails to apply (`apply-error` — none of that pass is applied).
- Each pass is tried on a copy. The canvas changes only when the pass is accepted, so a change made meanwhile (another tool's edit, a comment in the viewer, a git pull) is kept, unless the accepted pass changes the same property. If it removed a node the pass needs, the pass is dropped (`apply-error`); if the canvas was deleted or its file can no longer be read, the call returns an error.
- **Cancelling** the call stops the open model request. The pass in progress is dropped; passes already accepted stay. A failed re-render or re-judge does the same.
- Every **accepted** pass re-stamps `metadata.critique` + the build log. Costs one model call to judge, then two per pass (revise and re-judge), all by the same provider, and renders between passes (Chrome required).
- **It never gates presenting.** The heuristic `directive` does. If the loop stops (`max-iterations`, `no-improvement`) with `needsRevision` still `true`, present the design and name the failing axes (see [`canvas_evaluate`](#canvas_evaluate)).

**Return shape**

```json
{
  "iterations": [
    { "pass": 1, "overallBefore": 72, "failingAxes": ["variety"],
      "opsApplied": "U(\"cards\", { ... })", "overallAfter": 84 }
  ],
  "finalVerdict": { "rubric": { "...": {} }, "score": 84, "needsRevision": false, "failingAxes": [] },
  "stoppedReason": "passed"
}
```

### `generate_image`

Fills one image slot with a generated picture that suits the design.

| Param | Type | Description |
|-------|------|-------------|
| `canvasId` | string | Canvas ID |
| `nodeId` | string | The slot: an `image` node, or a frame that is empty or holds only an icon or an image |
| `prompt` | string | What the picture shows |
| `style` | string? | The look to keep across the canvas. The last one passed is remembered and reused by calls without one; `""` forgets it |
| `replace` | boolean? | Allow replacing a picture framesmith did not make |
| `provider` | string? | Who makes this one picture; only one you have chosen (default: [your choice](#choosing-who-makes-the-images)) |

```js
generate_image({ canvasId, nodeId: "cat-1-media", prompt: "A ceramic pour-over dripper on a stone counter", style: "soft morning light, muted tones" })
generate_image({ canvasId, nodeId: "cat-2-media", prompt: "A glass carafe of filter coffee" }) // same style
```

- The slot's shape, the canvas's background and accent colours, the style, "no text, no logos", and a line against generic AI gloss and clutter are added to the prompt.
- In a frame, the picture replaces the placeholder icon and fills the frame, cropped to cover, with its corner radius. The slot needs a width and a height of its own, at least 16 px each.
- It is saved as a JPEG sized for the slot at 2x, at most 1600 px on its longest side: 30 to 50 KB for a catalogue card, about 180 KB for a full-width banner.
- Call it again on the same slot for another picture; the old one is not kept. A picture framesmith did not make, or that changed since, is protected: the call returns an error and spends nothing, unless it has `replace: true`.
- If the slot is deleted or filled while the picture is being made, nothing is saved and the error says so. Other edits made meanwhile are kept.
- Returns `{ nodeId, provider, model, prompt, style?, width, height, bytes, replaced? }`, where `nodeId` is the image node and `prompt` is what was sent. The same facts are kept in the canvas's JSON under `metadata.images`, by image node, so you can always see which pictures are generated and by whom (in the viewer: **More**, **View JSON**).

**Generated pictures are stand-ins.** Replace them with real ones before a design claims to show your product, place or people.

A picture's data says nothing to an agent, so `read_nodes` shows an inline one longer than 500 characters as a marker (`<inline image/jpeg, 52 KB>`). `batch_design` and `replace_matching_properties` refuse that marker, before changing anything, so it can't overwrite the picture.

### `ai_provider`

Shows or sets who does the vision critique and who makes the images. With no arguments it only reports, as `{ critique: { … }, images: { … } }`:

| Field | Meaning |
|-------|---------|
| `active` | The provider in use, or `null` |
| `why` | What made it the one: a setting, your saved choice, or an API key |
| `problem` | Why the job can't be done, when it can't |
| `alsoAvailable` | The others that would work on this machine |
| `ignored` | Critique only: a `FRAMESMITH_LLM_PROVIDER` value that is not a provider |

When you save a choice but an environment variable outranks it, a `note` says so.

| Param | Type | Description |
|-------|------|-------------|
| `critique` | string? \| null | Who does the critique: a name from [its table](#choosing-who-does-the-critique) (`"codex"`, `"claude-code"`, …), `"none"` to turn it off and stop being asked, or `null` to forget the choice |
| `images` | string? \| null | Who makes the images: `"codex"`, `"openai"`, `"command"`, `"none"` or `null` |

A provider that can't do the job on this machine is refused, and then nothing is saved for either job. Choices are saved for you in `~/.framesmith/providers.json`, never in a repo.

#### Choosing who makes the images

| Provider | Uses | What you need |
|----------|------|---------------|
| `codex` | Your Codex login | [Codex CLI](https://github.com/openai/codex) installed and logged in |
| `openai` | Your OpenAI API key | `OPENAI_API_KEY` |
| `command` | Any program you write | `FRAMESMITH_IMAGE_COMMAND` |

This is separate from the critique, so each can go to a different AI. Claude Code can't make images, so a common setup when designing in Claude Code is: *"Use Codex for the framesmith critique and images."* Your agent calls `ai_provider({ critique: "codex", images: "codex" })`.

**Nothing is made until you have chosen, even with an API key set.** Each picture uses plan quota or API credit. The service gets the prompt with your colours and style, not your design. Until then `generate_image` returns an error that tells your agent what is available and to ask you; your answer is remembered, a no included. Setting `FRAMESMITH_IMAGE_PROVIDER` or `FRAMESMITH_IMAGE_COMMAND` in the MCP server's env is choosing, too.

- Codex took 30 to 40 seconds a picture when we measured it, and six for a catalogue took 66 seconds, five of them at once. If you design in Codex, raise `tool_timeout_sec` first: it stops any tool call after 60 seconds by default.
- Codex runs alone and limited, as for [the critique](#choosing-who-does-the-critique), with image generation on. framesmith takes the picture out of Codex's own `generated_images` folder; a call you cancel may leave one there.
- `openai` uses `gpt-image-2`; set `FRAMESMITH_IMAGE_OPENAI_MODEL` for another.
- `FRAMESMITH_IMAGE_COMMAND` is an absolute path, a name on `PATH`, or a JSON array with arguments (`["/usr/local/bin/my-painter", "--draft"]`). The program gets `{ "prompt": "…", "width": 736, "height": 400, "out": "/tmp/…/picture.png" }` on stdin and writes a PNG, JPEG or WebP to `out`. The size is a wish: another one is scaled down if needed, never stretched, and cropped only by the slot. To report a failure, exit with a code other than 0; the last line of stderr is shown.
- The order is the `provider` argument, `FRAMESMITH_IMAGE_PROVIDER` or `FRAMESMITH_IMAGE_COMMAND`, then your saved choice. The argument can only name one you have chosen, in either way. A `FRAMESMITH_IMAGE_PROVIDER` that can't make images stops with an error.

#### Choosing who does the critique

The critique can use an API key, or an AI tool you are already logged in to. It does not matter which AI you design with.

| Provider | Uses | What you need |
|----------|------|---------------|
| `anthropic` | Your Anthropic API key | `ANTHROPIC_API_KEY` |
| `openai` | Your OpenAI API key | `OPENAI_API_KEY` |
| `codex` | Your Codex login | [Codex CLI](https://github.com/openai/codex) installed and logged in |
| `claude-code` | Your Claude Code login | [Claude Code](https://code.claude.com/docs) installed and logged in |
| `command` | Any program you write | `FRAMESMITH_LLM_COMMAND` |

**With an API key** there is nothing to choose: it is used as soon as it is set (Anthropic first if both are).

**With Codex or Claude Code**, nothing runs until one has been chosen. Until then a critique returns without a score and tells your agent which ones are installed and to ask you. Your answer is remembered, a no included. You can also just say it:

- *Designing in Claude Code, critiqued by Codex:* "Use Codex for the framesmith critique." Your agent calls `ai_provider({ critique: "codex" })`.
- *Designing in Codex, critiqued by Claude Code:* "Use Claude Code for the framesmith critique." Your agent calls `ai_provider({ critique: "claude-code" })`.

A different AI from the one that made the design gives a more independent opinion. If you also have an API key set, the choice wins and the key is not used for the critique.

What to know before you choose one of them:

- Each critique uses some of your plan's quota and sends that service the screenshot. `canvas_revise` also sends the design's structure and text.
- framesmith starts the official program in a temp folder that holds only the screenshots, without your MCP servers, shell or web access, and stops it after two minutes (`FRAMESMITH_CLI_TIMEOUT_MS`) or 10 MB of output. It never reads your login, and hides `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from it. Codex can still open image files on your machine, but no other files.
- It is your agent that calls `ai_provider`. framesmith tells it to ask you first but can't check that it did. Ask it to show you `ai_provider` at any time.
- Each tool uses its own default model. Set `FRAMESMITH_LLM_CODEX_MODEL` or `FRAMESMITH_LLM_CLAUDE_CODE_MODEL` to change it.
- The `codex` or `claude` program must be on the `PATH` of the framesmith server; some MCP clients start servers with a short one. Copies inside a project's `node_modules` are ignored. macOS and Linux only.
- Codex stops any MCP tool call after 60 seconds by default. If you design in Codex, raise `tool_timeout_sec` for framesmith in `~/.codex/config.toml` before asking `canvas_revise` for more than one pass (180 covers three at the speeds we measured).

**With your own program**, set `FRAMESMITH_LLM_COMMAND` in the MCP server's env, as an absolute path, a name on `PATH`, or a JSON array with arguments (`["/usr/local/bin/my-critic", "--fast"]`). Setting it is choosing it. It gets one JSON object on stdin and prints the model's answer, and nothing else, to stdout:

```json
{
  "system": "You are a senior visual designer reviewing…",
  "user": "Evaluate this rendered design against the rubric…",
  "images": [{ "name": null, "path": "/tmp/framesmith-cli-x1/screens/1.png" }]
}
```

Send `system` and `user` to the model as they are, with the images in order, and pass its reply through unchanged. `system` already tells the model the format: a JSON object for a critique, `batch_design` edits for `canvas_revise`. A critique of several screens has one image per screen, each with its `name`, and `user` lists the names; otherwise `name` is `null`. To report a failure, exit with a code other than 0: the last line of stderr is shown. The images are deleted when the program ends.

Unlike Codex and Claude Code, your program is not restricted: it has your user's access and the server's environment, API keys included. The temp folder and the limits are the same.

**Which one is used:** the `provider` argument of `canvas_evaluate`, `project_evaluate` or `canvas_revise`, then `FRAMESMITH_LLM_PROVIDER` (a name from the table) or `FRAMESMITH_LLM_COMMAND`, then your saved choice, then an API key. The argument can name `codex`, `claude-code` or `command` only if you have chosen it. If the one that applies can't run or fails, you are told; framesmith never switches to another by itself.

Adding a built-in provider is one entry in the `providers` table in `src/providers.ts`.

## Resources

- **`framesmith://guidelines`** — markdown authoring guide: width strategies (fixed / percentage / fluid+cap / floor / fit-content), responsive hint semantics (`stack` / `wrap`), common patterns (pricing tiers, two-column hero, tag list, toolbar), and anti-patterns. Source: [`docs/GUIDELINES.md`](docs/GUIDELINES.md).

## Benchmark

`npm run bench` runs `canvas_evaluate` over a fixed corpus of canvases (a high-quality dashboard hero, a minimal well-formed canvas, an intentional-contrast-failure canvas) and diffs the result against [`benchmark/baselines.json`](benchmark/baselines.json). Catches drift in scoring across renderer / evaluator changes — exit code is nonzero on any score, issue-count, or issue-message change. Re-baseline with `npx tsx benchmark/run.ts --update` after intentional evaluator rewrites.

## Gradients

Nodes support linear and radial gradients via the `gradient` property:

```
# Linear gradient (angle in degrees)
I("parent", { type: "frame", width: 400, height: 200, gradient: { type: "linear", angle: 135, stops: [{color: "#667eea", position: 0}, {color: "#764ba2", position: 100}] } })

# Radial gradient
I("parent", { type: "frame", width: 200, height: 200, gradient: { type: "radial", stops: [{color: "#fff", position: 0}, {color: "#000", position: 100}] } })
```

When `gradient` is set, it takes precedence over `fill`. Both can coexist (`fill` as fallback).

## Shadows & Blur

Structured shadows, blur filters, and backdrop blur:

```
# Structured shadow (supports multiple shadows)
I("parent", { type: "frame", fill: "#fff", shadows: [{x: 0, y: 4, blur: 12, spread: 0, color: "rgba(0,0,0,0.15)"}] })

# Blur filter
I("parent", { type: "frame", fill: "#3b82f6", blur: 4 })

# Backdrop blur (single-function shorthand for `blur`)
I("parent", { type: "frame", fill: "rgba(255,255,255,0.5)", backdropBlur: 8 })

# Glassmorphism (composable backdrop-filter: blur + saturate + brightness + contrast)
I("parent", {
  type: "frame",
  fill: "rgba(255, 255, 255, 0.4)",
  backdropFilter: { blur: 12, saturate: 180, brightness: 110 }
})
```

The structured `backdropFilter` form takes precedence over `backdropBlur` when both are set. The renderer also emits the `-webkit-backdrop-filter` prefix so glass effects render in Safari/iOS without extra work.

The legacy `shadow` string property still works for simple cases.

## Icons

Two bundled sets are available via the `icon` node type, rendering as inline SVGs with configurable size and color:

**Lucide** (1,900+, stroke style) — unprefixed names, [browse here](https://lucide.dev):

```
I("parent", { type: "icon", icon: "search", iconSize: 24, iconColor: "#888" })
I("parent", { type: "icon", icon: "heart", iconSize: 32, iconColor: "#ef4444" })
```

**Material Symbols** (3,800+, fill style) — `material:` prefix, [browse here](https://fonts.google.com/icons):

```
I("parent", { type: "icon", icon: "material:check", iconSize: 24, iconColor: "#b71421" })
I("parent", { type: "icon", icon: "material:settings", iconStyle: "rounded" })
I("parent", { type: "icon", icon: "material:star-fill" })   # "-fill" suffix = filled variant
I("parent", { type: "icon", icon: "material:chevron_right" })   # multi-word names keep Material's underscores
```

Spelling differs by set: Lucide hyphenates (`chevron-right`), Material keeps underscores and needs the prefix (`material:chevron_right`). An icon name that resolves in neither set renders an empty slot, so `canvas_evaluate` warns on it (structure category; the mobile primitives' icon props too) and `canvas_autofix` rewrites it on an icon node or `button.icon` when exactly one spelling resolves.

`iconStyle` picks the Material variant (`"outlined"` default, `"rounded"`, `"sharp"`); it's ignored for Lucide.

## Input controls

`toggle`, `checkbox`, `radio`, and `select` are first-class node types — static renders with a `checked` / `value` / `disabled` state, so app UI doesn't have to be faked from frames and ellipses:

```
I("parent", { type: "toggle", checked: true })
I("parent", { type: "checkbox", checked: true })
I("parent", { type: "radio" })
I("parent", { type: "select", value: "Administrator", width: 220 })
I("parent", { type: "select" })                      # renders a muted "Select…" placeholder
I("parent", { type: "toggle", checked: true, disabled: true })   # 38% in $text-primary with disabled state tokens, else 50%
```

Colors default from the design system — `$accent` (falling back to `$primary`) for active states, `$border-strong` (else `$border`) for an unchecked control's outline or track and the select's border, `$bg-surface` / `$text-primary` for the select — with neutral fallbacks on unthemed canvases. Explicit `fill` / `stroke` / `color` override. Defaults: toggle 44×24, checkbox/radio 18×18, select `fit-content` (give it a `width` for form layouts).

All four controls are keyboard-focusable in the live viewer (`tabindex="0"`, a `:focus-visible` ring in `$focus-ring`, else `$accent`). A live focus never changes a capture, since nothing is focused in one; to draw the ring in a screenshot, set `state: "focus"` (see Element states above). `canvas_evaluate`'s `usability` category checks the things the renderer can't guarantee on its own: hit-target size, label association, and honest action copy — see the categories table below.

## SVG Paths

For custom shapes and brand marks beyond the Lucide library, use the `path` node type with a raw SVG `d` attribute:

```
I("parent", { type: "path", width: 24, height: 24,
  d: "M 12 2 L 22 22 L 2 22 Z", fill: "#f59e0b" })

# With stroke + viewBox (defaults to `0 0 width height`)
I("parent", { type: "path", width: 48, height: 48, viewBox: "0 0 24 24",
  d: "M 12 2 L 22 22 L 2 22 Z",
  fill: "none", stroke: "#000", strokeWidth: 2,
  strokeLinecap: "round", strokeLinejoin: "round" })
```

`fill`/`stroke`/`strokeWidth` apply to the path itself (not the wrapper). `d` and `viewBox` are validated for safe characters — anything that could break out of the attribute is rejected.

## Animations & Transitions

Reference a built-in keyframe to make a node animate in on page load. The renderer auto-emits the `@keyframes` block only when referenced.

```
I("hero", { type: "frame", animation: { name: "fadeIn", duration: 400 } })
I("title", { type: "text", animation: { name: "slideUp", duration: 300, delay: 100 } })
```

Built-in keyframe names: `fadeIn`, `slideUp`, `slideDown`, `scaleIn`. All end at the natural resting state with `animation-fill-mode: both`, so the start state applies pre-animation and the end state sticks after.

`animation`: `{ name, duration?: 300ms, delay?: 0ms, easing?: "ease-out", iteration?: 1 | "infinite" }`. Easing is whitelisted: `ease`, `ease-in`, `ease-out`, `ease-in-out`, `linear` (anything else falls back to `ease-out`).

`transition`: `{ property?: "all", duration, easing?: "ease", delay?: 0ms }`. Transitions only fire on a live state change (hover or focus in the viewer); a static `state` render has nothing to animate.

## Components

The usual path is `create_component` (see [Tools](#create_component)): build the subtree once, promote it, then stamp instances. Promoting is preferred over hand-authoring a `type: "component"` node from scratch because it keeps ids stable and reports back exactly which children are overridable:

```
create_component({ canvasId: "abc123", nodeId: "card-1", name: "Card" })
→ { "componentId": "cmp-card", "instanceId": "card-1", "overridableChildren": ["title", "subtitle"] }

I("document", { type: "instance", componentId: "cmp-card", overrides: { title: { content: "My Card" }, subtitle: { content: "Custom text" } } })
```

You can also define a component from scratch with `batch_design` (a frame subtree that gets registered directly, without an existing node to promote):

```
# Define a component
card=I("document", { type: "component", name: "Card", width: 300, fill: "#1a1a1a", cornerRadius: 12, layout: "vertical", padding: 16, gap: 8 })
I(card, { type: "text", name: "title", content: "Default Title", fontSize: 20, color: "#fff" })
I(card, { type: "text", name: "subtitle", content: "Default subtitle", fontSize: 14, color: "#888" })

# Create instances with overrides (matched by child name)
I("document", { type: "instance", componentId: card, overrides: { title: { content: "My Card" }, subtitle: { content: "Custom text" } } })
```

`copy_nodes` (see [Tools](#copy_nodes)) copies an instance — and the component def it references — into another canvas, so a shared shell is authored once and reused across sibling screens.

## Usage Example

A complete session designing a sign-in screen — the framesmith way: **start from a pattern, adapt it, and let the evaluator gate the result** (rather than building from a blank canvas and faking controls out of frames).

**1. Start from a vetted pattern, not a blank canvas**

```
canvas_create({ name: "Sign in" })
→ { "canvasId": "abc123", "viewerUrl": "http://localhost:3001/canvas/abc123", ... }

apply_structure({ canvasId: "abc123", structure: "auth" })
→ returns the placeholder node IDs to populate (au-title, au-sub, au-email, au-password, au-submit, ...)
```

The `auth` pattern already scores > 95 — a centered card with real form fields, a real submit button, honest placeholder copy, and an accent that isn't the default purple. You're adapting a good design, not inventing one.

**2. Adapt it — set the brand accent and the copy**

```
project_set_design_system({ projectId: "<the projectId from canvas_list / init>", variables: { colors: { accent: "#2563EB" } } })

batch_design({
  canvasId: "abc123",
  operations: `
    U("au-title", { content: "Welcome back" })
    U("au-sub", { content: "Sign in to continue to your workspace." })
  `
})
```

**3. Evaluate — and only present when the directive says READY**

```
canvas_evaluate({ canvasId: "abc123", mode: "fast" })
→ {
    "overallScore": 98,
    "issues": [],
    "directive": "READY TO PRESENT — 98/100, no blocking issues."
  }
```

If it came back `NOT READY`, you'd apply `canvas_autofix` (mechanical fixes) / `batch_design` (the rest) and re-evaluate until it clears — then `screenshot` and share the viewer URL. The directive is what keeps an unfinished design off the user's screen.

**4. Verify across breakpoints**

```
screenshot_responsive({ canvasId: "abc123" })   // renders mobile / tablet / desktop
```

## Running the viewer

The viewer runs in one of two modes — embedded (auto-starts inside the MCP server process) or standalone (long-lived in its own terminal). Standalone is recommended; the embedded mode stops the moment your MCP session ends, so any viewer URL you shared becomes unreachable.

### Standalone (recommended)

```bash
# In a separate terminal tab — stays alive independently of any MCP session
npx -p framesmith framesmith-viewer

# Or on a specific port
npx -p framesmith framesmith-viewer 3004
```

> Working from a clone instead of npm? Run `npm run viewer` (or `npm run viewer -- 3004`) from the repo root — same standalone viewer, run from source.

The standalone viewer:

- **Persists across sessions** — URLs keep working after Claude / Cursor / Windsurf finishes
- **Shared across projects** — multiple MCP sessions (from different projects) all use the same viewer
- **Auto-detects new canvases** — watches `~/.framesmith/canvases/` and every registered repo's `.framesmith/` for changes and picks them up immediately
- **Auto-detected by MCP** — when the MCP server starts, it probes for a running standalone viewer and uses it instead of starting its own
- **Yours only** — it listens on 127.0.0.1 and sends no CORS header, so other sites open in your browser can't read your canvases. Archiving, deleting and commenting are accepted only from the viewer's own pages (or from a script with no `Origin`, such as `curl`), and a request whose `Host` is not `127.0.0.1`, `localhost` or `[::1]` gets a 403, reads included, which blocks DNS rebinding

### Routes & API

- **Home** (`/`) — redirects to the default project's page
- **Project** (`/project/:id`) — one project's canvases as cards (score chip, type, size, edit date, state count), with a Live / Offline status, a search field (`?q=`) and Web / Mobile / Desktop app tabs (`?type=`) kept in the URL
- **Archive** (`/archive`) — archived canvases as a tree grouped by project (newest archived first); `?canvas=<id>` selects one, shown with its preview, project, archived date, score and size, a **Restore to <project>** button and **Delete permanently** (asks in a dialog)
- **Canvas detail** (`/canvas/:id`) — the rendered design, fitted to the pane with zoom (50–200%) and Fit buttons, breakpoint tabs (Mobile / Tablet / Desktop / Compare; a `desktop-app` canvas gets its window widths, the artboard and Compare), a **More** menu (View JSON, Copy canvas ID, Archive / Restore, Delete canvas) and a caption naming type, size and states; a canvas declared `mobile` opens 1:1 in a device frame with a **Show safe area** tool button instead of the tabs and zoom
- **Raw HTML** (`/canvas/:id/html`) — the rendered HTML for embedding or inspection
- **JSON API** (`/api/canvases`, `/api/canvas/:id/meta`, `/canvas/:id/inspector`) — programmatic access from `curl` or a local script (no CORS header, so not from a page on another site); each `/api/canvases` row carries the canvas's resolved `type` and `genre`, `/meta` carries a `contentKey` and a `feedbackKey`, and `/canvas/:id/inspector` returns `{ quality, design, nodeIndex }`
- **Fonts** (`/assets/fonts/<file>`) — the viewer's own faces (Inter, Space Grotesk), served from the font cache (`~/.framesmith/fonts/`)
- **Live auto-refresh** — the canvas page polls every 2 seconds and the project page every 3, so the browser updates as your agent runs `batch_design`; the project page reloads on any edit, rename, genre, type or state change, and the canvas page refreshes its Quality and Design system panels, its Feedback list and its comment counts without a reload

Unbound canvases persist to `~/.framesmith/canvases/` as JSON files, and canvases in a bound repo persist to that repo's `.framesmith/` (see [`canvas_bind`](#canvas_bind)). Both survive process restarts, and a running server loads files another session or a git pull adds to either store (on the next listing, or when a tool is given the id). The viewer shows both: the global store plus every repo registered in `~/.framesmith/registry.json`. Set `FRAMESMITH_VIEWER_URL` in the MCP server env to point at a viewer running on a non-default port.

## Workflow

The loop framesmith is built around — start from taste, adapt, and polish to the bar before anyone sees it:

1. Start the standalone viewer in a terminal tab: `npx -p framesmith framesmith-viewer`, and open its URL for live preview.
2. `canvas_create` → get a canvas ID (share the viewer URL).
3. **New project? Roll a direction first.** Ask product questions only, then `design_direction` with 5 to 7 candidates from the product's world; framesmith picks one by seed (show them if the user is there, else build the pick). `generate_design_system({ projectId, personality })` with neither `seed` nor `fonts` then writes its accent, faces, ground and ink, and the screen is READY only after its build passes the review against the direction (a state variant inherits its base's review: review the base). Only if the user says in their own words that the project should look conventional, record `design_direction({ projectId, conventional: { reason } })` instead.
4. Set the design system once — `generate_design_system` (seed + personality → the whole language: colors, fonts, type roles, radius/density, elevation, motion) is the fastest start; `workspace_set_design_system` / `apply_preset` / `set_variables` hand-author or adjust individual `$token`s. Skip it when step 3 already wrote the project's tokens from its direction.
5. **`apply_structure`** → stamp a vetted page pattern (on a phone canvas, the mobile realisation of the same name), then adapt it with `batch_design` (real icons, controls, and components — not faked from frames). This is the starting point; a blank canvas is the slow, sloppy path.
6. Watch the viewer auto-refresh as you design; `screenshot` to check the render.
7. **`canvas_evaluate`** → read the `directive`. Resolve every warning and cliché tell (`canvas_autofix` for the mechanical subset, `batch_design` for the rest), then re-evaluate. Repeat until it says `READY` — only then present the design.
8. **Final polish, when a provider is configured:** `canvas_evaluate({ mode: "llm" })` scores the render on the fixed five-axis rubric, `canvas_revise` addresses the failing axes, re-judge until it passes or `canvas_revise` stops. The heuristic gate is the floor; the critique loop is the ceiling. Treat it as the standard last step, not an optional extra. It never blocks presenting: if axes still fail when `canvas_revise` stops, present the design and name the failing axes. No API key? Codex or Claude Code can do it on the plan you already have ([how](#choosing-who-does-the-critique)). Without any of them the heuristic directive decides readiness either way, and the result says the critique was skipped.
9. `screenshot_responsive` → confirm it holds at mobile / tablet / desktop.
10. `canvas_diff` / `canvas_sync_from_url` / `canvas_check_drift` → compare versions, or check the shipped app hasn't drifted from the approved design — pixel-level or structural.
11. `export` → save final designs to PNG/PDF.

## Development

```bash
git clone https://github.com/vicmaster/framesmith.git
cd framesmith
npm install
npm run build
```

### Scripts

| Command | What it does |
|---------|--------------|
| `npm run build` | Compile TypeScript to `dist/`. Required before the installed MCP server picks up changes — it loads `dist/index.js`. |
| `npm run dev` | Run the server directly via `tsx` for local iteration. Does not affect the registered MCP server. |
| `npm run viewer [port]` | Start the standalone viewer (default auto-picks from 3001). |
| `npm test` | Run `test/unit`, every test that needs only Node (about a minute and a half). Alias for `test:fast`. |
| `npm run test:full` | The above plus `test/browser` and `test/e2e` (the tests that drive the MCP server or CLI). Needs a Chrome, Chromium or Edge, found the same way the server finds one (see `FRAMESMITH_CHROME_PATH` below). |
| `npm run typecheck:tests` | Type-check the tests (`tsx` runs them without checking types). |
| `npx tsx scripts/run-tests.ts <substring>` | Run just the tests whose path matches, such as `cliche` or `unit/`. |
| `FRAMESMITH_TEST_JOBS=<n>` | How many tests run at once. By default unit tests run one per core minus one (up to 6) and browser/e2e tests half that (up to 3); `1` runs them one at a time. A test that times out while others run beside it gets one more run alone; passing then counts, but it is listed as passed on retry. |
| `npx tsx test/unit/test-cliche.ts` | Run a single test script directly, from the repo root. |

The runner gives each test its own temp folder (`TMPDIR`) and removes it when the test ends, however it ends, so test runs leave nothing in the system temp dir. A test run directly removes the store `test/env.ts` made for it; other temp folders it makes stay until the system cleans them.

### Env vars

| Variable | Purpose |
|----------|---------|
| `FRAMESMITH_VIEWER_URL` | Point the MCP server at an external viewer (skips starting an embedded one). Use a loopback URL (`localhost` or `127.0.0.1`): the viewer refuses any other host name, so a proxy or tunnel that rewrites the host gets a 403. |
| `FRAMESMITH_VIEWER_PORT` | Override the standalone viewer's port. |
| `FRAMESMITH_CHROME_PATH` | Browser binary for screenshots/exports. Without it, framesmith tries `PUPPETEER_EXECUTABLE_PATH`, then an installed Chrome, Chrome for Testing, Chromium or Edge, then a Chrome it downloaded before (`~/.framesmith/browsers/`), then Puppeteer's cache (`~/.cache/puppeteer`); with none of those, the first render downloads Chrome once into `~/.framesmith/browsers/`. A path that is not a browser is an error, never skipped. Set it in the MCP server's env config — clients often launch servers with a minimal env. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Make the vision critique available. See [Choosing who does the critique](#choosing-who-does-the-critique). `OPENAI_API_KEY` can also make images, once [you choose it](#choosing-who-makes-the-images). |
| `FRAMESMITH_LLM_PROVIDER` | Who does the critique: `anthropic`, `openai`, `codex`, `claude-code` or `command`. Outranks the choice saved with `ai_provider`. Any other value is ignored, and the result says so (`llmNote`, `flowNote`, or `note` in `canvas_revise`). |
| `FRAMESMITH_LLM_COMMAND` | Your own program for the critique: a path, or a JSON array with arguments. |
| `FRAMESMITH_LLM_ANTHROPIC_MODEL`, `FRAMESMITH_LLM_OPENAI_MODEL` | Models for the API keys (defaults `claude-sonnet-4-6`, `gpt-4.1`). |
| `FRAMESMITH_LLM_CODEX_MODEL`, `FRAMESMITH_LLM_CLAUDE_CODE_MODEL` | Models for Codex and Claude Code (default: their own). |
| `FRAMESMITH_IMAGE_PROVIDER` | Who makes images: `codex`, `openai` or `command`. Outranks the choice saved with `ai_provider`. |
| `FRAMESMITH_IMAGE_COMMAND` | Your own program for images: a path, or a JSON array with arguments. |
| `FRAMESMITH_IMAGE_OPENAI_MODEL` | Model for `openai` images (default `gpt-image-2`). |
| `FRAMESMITH_CLI_TIMEOUT_MS` | How long Codex, Claude Code or your command may take per answer or picture (default 120000). |

### Conventions

- ESM only (`"type": "module"`). Imports in TypeScript source use `.js` extensions even when the source file is `.ts`.
- Don't edit `dist/` — it's regenerated by `tsc`.
- New MCP tool? Register it in `src/index.ts`, document it in the Tools section above, and update `VISION.md`'s phase checklist.

## Who built this

Built by [Victor Velázquez](https://victorvelazquez.dev) — COO at [MagmaLabs](https://www.magmalabs.io) and author of [*The Agentic Engineer*](https://leanpub.com/theagenticengineer).

## License

MIT — see [LICENSE](LICENSE).

Copyright (c) 2026 Victor Velazquez.
