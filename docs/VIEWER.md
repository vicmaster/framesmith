# The viewer

![framesmith viewer — the workspace sidebar on the left (each project with its canvas count, Archive pinned at the bottom) and the Pattern library project on the right: a search field, Web / Mobile / Desktop app tabs with their counts, and the vetted page patterns (auth, bento-grid, catalogue, dashboard, editorial-longform, marquee-hero, onboarding, pricing, settings) as live thumbnails, each with its quality score on the corner, neutral at the bar and amber below it (the dashboard at 95). The header reads "18 canvases · 1 below the bar" beside a green Live status.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-dashboard.png?v=3.3)

> Above: the framesmith viewer, showing the built-in **pattern library**: the vetted page archetypes an agent starts from, each with its live quality score against the bar. Workspaces and projects sit in the sidebar; you browse canvases like design files, search them by name and filter them by type.

Run `npx -p framesmith framesmith-viewer` to start the standalone browser viewer (it takes the first free port from 3001 up; pass a port to pin one). Open a web canvas to review it at multiple breakpoints and compare them side-by-side (a canvas declared `desktop-app` offers the narrower windows of its profile instead, 1024 and 1280 under a 1440 artboard); open any canvas to leave comments, or use its **More** menu to view its JSON, copy its ID, and archive or delete it. Archived canvases leave the gallery for the **Archive** page: a tree grouped by project, where the selected canvas shows its preview, project, archived date, score and size, and you restore it to its project or delete it for good (a dialog asks first). The preview opens fitted to the pane's width, with zoom (50 / 75 / 100 / 150 / 200%) and Fit buttons; a moon button, **Preview in dark**, shows the dark theme when the design system has one. Cards keep each artboard's proportions (between a phone held upright and 2:1; a longer page shows its top), so phone screens are portrait cards. A canvas declared `mobile` opens at 1:1 in a device frame instead of the breakpoint tabs and zoom, with a **Show safe area** tool button that shades the status-bar and home-indicator insets (47 and 34 on the default `iphone-390`). The overlay is viewer-only: it never changes a screenshot.

![framesmith canvas detail view — the dashboard pattern fitted in the preview (sidebar navigation, three KPI cards, a line chart with an area fill beside a recent-activity feed) with the Quality inspector on the right: 95 / 100 with a "Below the bar" chip, a reason line ("Coverage holds it back: …"), the categories lowest first with Coverage at 30, and the grouped issues, each with a "Show n nodes" link. The toolbar shows the back link to Pattern library, the Mobile / Tablet / Desktop / Compare tabs, a Comment button, the More menu and a Live status.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-canvas.png?v=3.3)

> Above: a canvas in the detail view with the **Quality inspector** on the right — the same `canvas_evaluate` score the agent sees, with the categories lowest first and the grouped issue list; the tabs along the top switch to the **Design system** and **Feedback** panels. The toolbar carries the project back link, the canvas's designed states as a nav, breakpoint tabs with Compare, a **Comment** button with the open-comment count for point-and-tell feedback, a **More** menu (View JSON, Copy canvas ID, Archive or Restore, Delete canvas) and a Live / Offline status; zoom, Fit and Preview in dark sit in the preview tools.

**Quality panel.** The canvas detail view shows a read-only **Quality** tab on the right: the heuristic `canvas_evaluate` score as "NN / 100" with an **At the bar** (96 and above) or **Below the bar** (95 or below) chip, a reason line ("Coverage holds it back: …", or "Every category is at 100."), the structure, genre and preset the canvas was built from, the vision critique when one exists, the categories lowest first, and the issues grouped as `canvas_evaluate` groups them for agents ("N findings in M groups", errors first). Each row reads `Category · kind`, where the kind is the cliché tell, **auto-fixable** when `canvas_autofix` can resolve it, or the severity; the suggestion is the row's tooltip, and **Show n nodes** outlines its nodes in the live preview. Every gallery card also shows a score chip on its thumbnail: neutral at 96 and above, amber at 95 or below (the quality bar), so canvases under the bar stand out at a glance. The project header sums it up as "N canvases · M below the bar". The score matches what your agent sees over MCP (same fast-mode evaluation, relaxed by the canvas's stored genre and applied preset) — it's computed for display only and never written back.

![framesmith point-and-tell feedback — the auth pattern in the detail view with its Continue button outlined, and the Feedback tab on the right listing two open comments, the selected one pinned to that button ("Say what happens next: \"Sign in\" instead of \"Continue\"."), each with Resolve and Delete, and below them a resolved comment with the agent's reply.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-feedback.png?v=3.3)

> Above: **point-and-tell**: a comment pinned to the Continue button is selected in the Feedback tab, so the preview outlines its element; the tab tracks open comments and shows the agent's reply on a resolved one.

**Feedback panel.** Point-and-tell: press **Comment** in the toolbar and a popover opens under it. Click an element in the preview to pin the note to it (chips re-scope the anchor from the exact element up to its card, section, or the whole page); without a click the note is about the whole page. The **Feedback** tab lists open comments (its count, and the Comment button's, is the open count) with click-to-highlight, lets you resolve or delete them (deleting asks first), and shows the agent's resolution note as a reply once it has addressed the item. The list and the counts refresh on their own: a comment the agent resolves with `resolve_feedback` moves to Resolved while you watch. Comments persist on the canvas itself (`metadata.feedback` — git-diffable in bound repos) and the agent reads them over MCP via `get_feedback`; open feedback blocks the agent from presenting, same as open quality issues.

**Design-system panel.** A second inspector tab shows the canvas's effective design tokens — color swatches, type scale, spacing, and radius — resolved through the full workspace ▸ project ▸ canvas inheritance chain. Each section notes its dominant source layer, and any token resolving from a *different* layer is tagged (`canvas` / `project` / `workspace`) so you can see at a glance what a given canvas customized versus inherited.

Designs are authored through MCP tool calls from your AI assistant — in the viewer you review, comment, and manage lifecycle; you don't edit nodes. Unbound canvases persist to `~/.framesmith/canvases/` (canvases in a [bound repo](REFERENCE.md#canvas_bind) live in its `.framesmith/` instead) so the viewer keeps showing them across sessions.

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

Unbound canvases persist to `~/.framesmith/canvases/` as JSON files, and canvases in a bound repo persist to that repo's `.framesmith/` (see [`canvas_bind`](REFERENCE.md#canvas_bind)). Both survive process restarts, and a running server loads files another session or a git pull adds to either store (on the next listing, or when a tool is given the id). The viewer shows both: the global store plus every repo registered in `~/.framesmith/registry.json`. Set `FRAMESMITH_VIEWER_URL` in the MCP server env to point at a viewer running on a non-default port.
