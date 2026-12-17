# Framesmith — Open-Source Visual Design Server for AI

An MCP server that gives any AI assistant a visual canvas. Send JSON operations, get screenshots back. Works with Claude Code, Cursor, Windsurf, VS Code + Copilot, or any MCP-compatible client.

---

## Why

- AI coding tools need a way to mockup UI before building code
- No open-source alternative exists for "AI-driven visual design via MCP"
- Pencil.ai proved the workflow works, but it's proprietary and closed
- Every AI assistant should be able to sketch, not just code

---

## Architecture

```
┌─────────────────────────────────────────────┐
│  MCP Client (Claude Code, Cursor, etc.)     │
│  Sends: batch_design(), screenshot(), etc.   │
└────────────────┬────────────────────────────┘
                 │ MCP (stdio or http)
┌────────────────▼────────────────────────────┐
│  Framesmith Server (Node.js)                │
│                                             │
│  ┌──────────────┐  ┌─────────────────────┐  │
│  │ Scene Graph   │  │ Operation Engine    │  │
│  │ (JSON tree)   │──│ insert/update/copy  │  │
│  │              │  │ delete/move/replace │  │
│  └──────┬───────┘  └─────────────────────┘  │
│         │                                    │
│  ┌──────▼───────────────────────────────┐   │
│  │ HTML/CSS Renderer                     │   │
│  │ Inline CSS + Flexbox                 │   │
│  │ Renders scene graph → HTML document   │   │
│  └──────┬───────────────────────────────┘   │
│         │                                    │
│  ┌──────▼───────────────────────────────┐   │
│  │ Puppeteer (headless Chromium)         │   │
│  │ Screenshots, export to PNG/PDF        │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
```

---

## Core Concepts

### Scene Graph
A JSON tree of nodes. Each node has a type, properties, and optional children.

```json
{
  "id": "frame-1",
  "type": "frame",
  "name": "Login Form",
  "width": 400,
  "height": "fit-content",
  "layout": "vertical",
  "gap": 16,
  "padding": 32,
  "fill": "#111111",
  "cornerRadius": 8,
  "children": [
    { "id": "title", "type": "text", "content": "Sign In", "fontSize": 24, "color": "#ffffff" },
    { "id": "email", "type": "frame", "width": "100%", "height": 40, "fill": "#1a1a1a", "cornerRadius": 6 }
  ]
}
```

### Key design decision: HTML/CSS as the rendering engine
Instead of building a custom canvas renderer, we render the scene graph to HTML elements with inline CSS. This gives us:
- Flexbox layout for free (no custom layout engine)
- Text rendering and wrapping for free
- CSS gradients, shadows, borders, opacity — all free
- Puppeteer screenshots of real browser rendering

The tradeoff: we're limited to what CSS can do (no arbitrary vector paths initially). But for UI mockups, CSS handles 95% of use cases.

---

## Node Types

| Type | Description | CSS Mapping |
|------|-------------|-------------|
| `frame` | Container with layout, fill, border | `div` with flexbox |
| `text` | Text content with typography | `p`/`span` with font styles |
| `rectangle` | Simple shape | `div` with dimensions |
| `ellipse` | Circle/oval | `div` with `border-radius: 50%` |
| `image` | Image from a file path, URL or data URI | `img` or `background-image` |
| `icon` | Icon from Lucide/Material | SVG inline |
| `component` | Reusable subtree | Cloned with overrides |
| `instance` | Reference to a component | Rendered from source + overrides |

---

## MCP Tools

### `canvas_create()`
Create a new canvas (document). Returns a canvas ID.

### `canvas_list()`
List all open canvases.

### `batch_design(canvasId, operations)`
Execute multiple operations in sequence. Operations:
- `I(parent, nodeData)` — Insert a node
- `U(nodeId, updates)` — Update node properties
- `D(nodeId)` — Delete a node
- `C(nodeId, parent, overrides)` — Copy a node
- `M(nodeId, newParent, index)` — Move a node
- `R(nodeId, newNodeData)` — Replace a node

### `screenshot(canvasId, nodeId?, options?)`
Render the canvas (or a specific node) to a PNG image.
Options: `width`, `height`, `scale`, `format` (png/jpeg/webp).

### `snapshot_layout(canvasId, nodeId?, maxDepth?)`
Return computed bounding boxes for all visible nodes. Useful for understanding spatial relationships.

### `read_nodes(canvasId, nodeIds?, patterns?)`
Read node data from the scene graph. Filter by ID, type, name pattern.

### `get_variables(canvasId)`
Read design tokens/variables defined in the canvas.

### `set_variables(canvasId, variables)`
Set design tokens (colors, spacing, typography scales).

### `export(canvasId, nodeIds?, format, outputPath)`
Export nodes to files (PNG, JPEG, WebP, PDF).

### `list_presets()`
List available style guide presets with descriptions.

### `apply_preset(canvasId, preset)`
Apply a style guide preset (dark, light, material, minimal) to a canvas.

### `screenshot_responsive(canvasId, breakpoints?, scale?)`
Render a canvas at multiple viewport sizes (mobile, tablet, desktop). Returns one screenshot per breakpoint.

### `canvas_diff(canvasId1, canvasId2, width?, height?, scale?)`
Compare two canvases visually. Returns a diff image highlighting changed regions in red, plus a change percentage.

---

## Design Tokens / Variables

Built-in variable system for consistent design:

```json
{
  "colors": {
    "bg-primary": "#0a0a0a",
    "bg-surface": "#111111",
    "text-primary": "#ffffffcc",
    "text-muted": "#ffffff4d",
    "accent": "#3b82f6"
  },
  "spacing": {
    "xs": 4, "sm": 8, "md": 16, "lg": 24, "xl": 32
  },
  "radius": {
    "sm": 4, "md": 8, "lg": 16
  },
  "typography": {
    "body": { "fontFamily": "Inter", "fontSize": 14 },
    "heading": { "fontFamily": "Inter", "fontSize": 24, "fontWeight": 700 },
    "mono": { "fontFamily": "JetBrains Mono", "fontSize": 13 }
  }
}
```

Reference in nodes: `"color": "$text-primary"`, `"gap": "$spacing.md"`

---

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Runtime | Node.js 20+ |
| MCP SDK | `@anthropic-ai/sdk` or `@modelcontextprotocol/sdk` |
| Transport | stdio (default) + HTTP/SSE (optional) |
| Rendering | Puppeteer + inline CSS (Flexbox) |
| Icons | Lucide (1,900+) and Material Symbols, shipped as generated data in icons/ |
| Schema | TypeScript types + JSON Schema for validation |
| Package | `framesmith` on npm |
| License | MIT |

---

## Phases

### Phase 1 — MVP (v0.1)
- [x] Project scaffolding (TypeScript, ESM, npm package)
- [x] Scene graph data model + CRUD operations
- [x] HTML/CSS renderer (frame, text, rectangle, ellipse, image)
- [x] Puppeteer integration for screenshots
- [x] MCP server with `batch_design()` and `screenshot()` tools
- [x] Basic design tokens/variables
- [x] `read_nodes()` and `snapshot_layout()` tools
- [x] README with installation + usage examples

### Phase 2 — Components & Polish (v0.2)
- [x] Reusable components (define once, instance many times with overrides)
- [x] Icon support (Lucide icon set bundled)
- [x] Multiple canvases (parallel design sessions)
- [x] Export to PNG/PDF
- [x] Style guide presets (dark mode, light mode, material, etc.)
- [x] `canvas_list()` and `get_variables()` / `set_variables()` tools

### Phase 3 — Advanced (v0.3)
- [x] Gradients (linear, radial)
- [x] Shadows and blur effects
- [x] Responsive breakpoints (render same design at different widths)
- [x] Diff mode (visual diff between two canvases)

### Phase 4 — Design Systems & Viewer (v0.4)
- [x] DESIGN.md import (`import_design_md` tool) — parse Google Stitch / awesome-design-md format into presets
- [x] Dynamic preset registration — imported design systems become `apply_preset`-able
- [x] Viewer: content no longer cut off by toolbar header
- [x] Viewer: responsive breakpoints reload HTML at target width (content reflows)
- [x] Renderer: `max-width: 100%` on fixed-width elements for viewport adaptation
- [x] Renderer: `overflow-x: hidden` + `min-height` instead of `overflow: hidden` + fixed height

#### Pending improvements
- [x] Responsive padding scaling — `clamp()` so paddings >= 32px shrink on narrow viewports
- [x] Responsive font scaling — `clamp()` so fonts >= 24px shrink on smaller breakpoints
- [x] Viewer navbar adaptation — detail-page toolbar wraps to two rows on viewports <= 640px
- [x] DESIGN.md parser: filter out non-color values (e.g. full box-shadow strings) from colors map
- [x] DESIGN.md parser: extract component patterns (buttons, cards, badges) as reusable canvas components

### Phase 5 — Responsive Layout (v0.5)

Designs must genuinely adapt across breakpoints, not just rescale. Today switching the viewport resizes the iframe, but the scene graph has no rules for reflowing — fixed-width columns clip on mobile and leave dead white space on desktop. Phase 4 added `clamp()` padding/font scaling; this phase makes *layout* itself responsive.

Authoring model: **desktop-first, adapt down.** Responsive behavior is expressed with a single `responsive` enum hint on container nodes (not a verbose per-breakpoint map) — the renderer infers the media queries. `at: { tablet, mobile }` and `hidden` are the escape hatch for what a hint can't say.

- [x] `responsive` hint on containers — `stack` (horizontal → vertical below breakpoint), `wrap` (children wrap instead of overflowing), `fixed` (never reflows, e.g. toolbars)
- [x] Renderer maps the `responsive` hint to CSS (media queries, `flex-wrap`, `flex-direction`)
- [x] Fluid widths — support `minWidth` / `maxWidth` alongside percentage `width` strings so containers shrink within bounds instead of clipping
- [x] Root document fills/centers the viewport cleanly — no dead white canvas on wide screens
- [x] AI guidance — tool descriptions / guidelines steer the assistant toward fluid widths + `responsive` hints instead of hardcoded px
- [x] `screenshot_responsive` + viewer reflect true reflow, not just an iframe resize
- [x] Viewer shows the adaptation clearly — side-by-side breakpoint comparison, not just toggle buttons
- [x] (Optional / stretch) per-breakpoint override map as an escape hatch for nodes needing precise control — `at: { tablet, mobile }` on any node, plus `hidden`

### Phase 6 — Evaluation & AI Loops (v0.6)
- [x] Heuristic design scoring (`canvas_evaluate`) — 5 weighted categories (spacing, color, typography, structure, consistency), 0–100 overall score
- [x] Per-node actionable issues with `nodeId` references for closed-loop fixes
- [x] Two modes: `fast` (JSON-only, <100ms) and `detailed` (Puppeteer-based pixel overlap)
- [x] Category filtering for targeted re-evaluation
- [x] Benchmark suite — track scoring stability across a fixed corpus of designs
- [x] Auto-fix suggestions emitted as ready-to-run `batch_design` operations
- [x] LLM-judge mode (optional secondary evaluator using a vision model on the screenshot)

### Phase 7 — Workspace UI overhaul (v0.7)

A flat dashboard of every canvas works at 5–10 canvases; it breaks down at 20+. Users will run more than one project through framesmith, and today there's no way to group, archive, or visually separate work across projects. Plus the viewer chrome doesn't match the polish of the designs it renders. This phase introduces a `Workspace > Project > Canvas` hierarchy on the MCP side (so the AI can organise work), a Figma-style sidebar in the viewer, and a UI refresh that brings the chrome up to the level of the content.

Authoring intent: **the AI is the primary author**, so hierarchy lands as MCP tools first; the viewer becomes the secondary client that reflects those tools' state.

- [x] Data model — introduce `Workspace` and `Project` entities; auto-migrate existing canvases into a default `Personal` workspace + `Untitled` project on first load (no manual intervention required)
- [x] MCP tools — Workspaces: `workspace_create`, `workspace_list`, `workspace_rename`, `workspace_delete`
- [x] MCP tools — Projects: `project_create`, `project_list`, `project_rename`, `project_delete`
- [x] MCP tools — Canvas lifecycle: `canvas_move` (between projects), `canvas_archive`, `canvas_delete`; `canvas_create` accepts optional `projectId`
- [x] Thumbnails — empty / never-rendered canvases get a distinct placeholder treatment (the current silent-white panel is the dominant visual at >5 canvases)
- [x] Viewer — Figma-style collapsible left sidebar: workspaces → projects, with active-state highlighting
- [x] Viewer — main pane is project-scoped: breadcrumb + canvas grid for the selected project; clear empty-states
- [x] Viewer — archive surface (separate sidebar entry); restore + permadelete actions
- [x] Viewer — premium UI refresh across gallery, detail page, and compare view (typography, spacing, color, micro-interactions)

### Phase 8 — Renderer expressiveness (v0.8)

The slice 5 UI refresh hit ceilings the current renderer can't cross: no `backdrop-filter` (so no real glassmorphism), no custom font loading (typography stuck on the system stack), no SVG path support (custom icons like the archive box / logo mark are approximated with stroked rectangles), and no transitions/animations (state changes feel instant, not crafted). Each of these is what separates "competent dark UI" from "designer says wow." This phase expands the renderer's expressivity vocabulary so future designs aren't bottlenecked by what the scene graph can express.

Surfaced during Phase 7 — every item came from a concrete design moment we wanted but couldn't render.

- [x] `backdrop-filter` support — `blur` / `saturate` / `brightness`; enables glassmorphism on cards, modals, sticky toolbars
- [x] Custom font loading — `fontFamily` URLs (Google Fonts or hosted .woff2) loaded via `@font-face` in the renderer's `<head>`; canvas-level `fonts` array for declarations
- [x] SVG path primitives — `path` node type with `d` attribute support so iconography stops being approximated rectangles
- [x] Transitions + animations — structured `animation` ({ name, duration, delay, easing, iteration }) referencing a built-in keyframe library (`fadeIn`, `slideUp`, `slideDown`, `scaleIn`) auto-emitted only when referenced; structured `transition` ({ property, duration, easing, delay }) with safe identifier validation
- [x] `position: absolute` foot-gun fix — automatic `position: relative` injection on a frame when any descendant uses `position: absolute` without a positioned ancestor (a real bug that bit the slice 5 mock)
- [ ] (Stretch) CSS variables exposed at the node level for token-driven theming inside a canvas (precursor to Phase 9 design systems)

### Phase 9 — Workspace-level design systems (v0.9)

Design tokens already live on `Canvas.variables` (colors / spacing / radius / typography) and the preset system can apply named systems per-canvas. Promote that to **workspace-inherited** tokens: a workspace declares a design system once, all projects + canvases under it inherit by default with explicit per-canvas overrides allowed. Closes the loop on "I'm working on Coide; every Coide canvas should follow Coide's design system."

- [x] `Workspace.designSystem` field (inline `DesignVariables`); symmetric `Project.designSystem` for project-level overrides
- [x] Resolution order at render: canvas variables → project → workspace → built-in defaults (rightmost wins via `mergeDesignTokens`)
- [x] MCP tools: `workspace_set_design_system`, `workspace_get_design_system`, `workspace_apply_preset` (+ symmetric `project_*` trio)
- [x] Preset migration: existing presets are workspace/project-installable via `*_apply_preset` tools
- [x] Guidelines update: when authoring, reach for workspace tokens instead of literal hex codes

### Phase 10 — Canvases that live in the repo (v1.0)

Today every canvas lives in `~/.framesmith/canvases/`, keyed by ID and decoupled from the code it designs for. A design can't travel with the repo, get reviewed in a PR, or be opened by a teammate who clones the project. Proprietary tools solve this with an encrypted project file dropped into the working directory; framesmith can do it better — an open, human-readable, git-committable file checked in alongside the code. Shipping this as the v1.0 headline makes "your design lives in your repo" the story of the 1.0 release.

Authoring intent: this is the open-JSON differentiator made tangible — **design lives in your repo**, diffable in review, not locked in a separate encrypted store. The file **embeds the full scene graph** so a clone is self-contained.

**Source-of-truth rule (decided):** a canvas is *either* repo-bound *or* global, never both — so there is nothing to "reconcile." When a repo has `.framesmith/`, it is authoritative; `~/.framesmith` holds no competing copy of a bound canvas.

_Slice 1 (shipped): binding, source-of-truth persistence, deterministic serialization, walk-up auto-detect, `canvas_bind` tool. Slice 2 (shipped): repo registry + viewer aggregation (global + every bound repo). Slice 3 (shipped): external-change safety (mtime reload, no clobber) + `schemaVersion` forward-compat guard + asset externalization (`.framesmith/assets/`) + viewer lifecycle write-back. **Phase 10 complete.**_

A repo binds a whole **workspace** (not a single project): `.framesmith/workspace.json` plus one subdirectory per project, each holding one open-JSON file per canvas — so a codebase's design system, UI, and release surfaces stay organised as they are in the gallery.

- [x] `.framesmith/` dir at the repo root is the source of truth — `workspace.json` (binding + projects[] + `schemaVersion`) and per-project subdirs of slug-named canvas files (full scene graph embedded)
- [x] Self-contained clones — `workspace.json` carries the workspace design system + per-project token overrides so a fresh clone with empty global state resolves tokens identically
- [x] Auto-bind by project-root walk-up — server finds the nearest `.framesmith/` / `.git` from cwd and scopes to that virtual workspace; bound entities never register in global `workspaces.json` / `projects.json`
- [x] Global store becomes a read-only cache + repo registry — bound repos record their `.framesmith/` in `registry.json`; the standalone viewer rebuilds a read-only mirror of every registered repo on load (and on registry change), keeping its unified cross-project gallery. The cache is derived, never authoritative; the MCP server's own store stays scoped to its context
- [x] Deterministic, text-only serialization — sorted keys / stable indent / trailing newline so diffs stay reviewable and git merges conflict only on the *same* canvas
- [x] Asset externalization — inline `data:` images are extracted to `.framesmith/assets/<content-hash>.<ext>` on write (deduped by content) and rehydrated on read, so committed canvas JSON stays small and diff-friendly while the in-memory canvas keeps inline images
- [x] External-change safety — `ensureFresh` reloads a canvas from disk before any tool reads or writes it when its mtime changed (before mutation only until the Phase 33 follow-up) (git pull / branch switch / hand-edit), so the agent never clobbers an external edit; a vanished target node then surfaces a not-found error; deleted files drop from the store. `schemaVersion` forward-compat guard on `workspace.json` load (newer files read best-effort with a warning; migration hook in place); workspace.json (workspace + project design systems) gets the same check via `ensureWorkspaceFresh` in workspaces.ts, so a pulled design-system change is picked up live and never overwritten by the server's next workspace/project write; freshness is tracked as mtime + size and recorded only after a successful read or the server's own write, and when the file exists but can't be parsed (half-written mid-pull, or git conflict markers) reads keep the in-memory copy with a warning while every workspace/project write is refused with an actionable error instead of overwriting the conflicted file
- [x] Round-trip — clone the repo, open the viewer, see the same canvases; the file diffs cleanly in code review
- [x] Viewer lifecycle write-back — archive / delete on a mirrored repo canvas writes to its `.framesmith/` file (not the global store), survives reload, and cross-process edits are caught by external-change safety
- [x] Sharpen the Pencil contrast — open JSON you own in the repo vs an encrypted project file

### Phase 11 — Design variety & anti-sameness (v1.1)

Left to their own devices, AI assistants converge on the same handful of layouts — a centered hero, a three-card row, a dark surface with one accent. framesmith hands the agent primitives but no sense of *structure* to choose from, and no memory of what it built last time, so every session drifts toward the same shape. Two levers fix this: a library of named page structures (layout scaffolds the agent stamps down and fills, distinct from color presets), and a per-project build log that records what was made so the next canvas is nudged to differ.

Authoring intent: structures are scene-graph data, not prompt text — the agent applies one, then **renders and verifies** it, an advantage code-only tooling doesn't have.

- [x] Layout scaffold library — named page structures (marquee-hero, bento-grid, stat-led, editorial-longform, split-workbench, catalogue) as partial scene trees with labeled placeholder children; distinct from color/token presets _(Slice A)_
- [x] `list_structures` / `apply_structure` tools — agent picks a structure, gets a filled-in skeleton to populate, then renders + verifies it _(Slice A)_
- [x] Structure taxonomy — each scaffold tagged on independent axes (heroTreatment, density, rhythm, alignment) so "differs from last" is computable, not a vibe _(Slice A)_
- [x] Per-project build log — record structure + preset + key axes for each canvas authored under a project; dual-backend (global `~/.framesmith/build-logs.json` keyed by project, repo-bound `.framesmith/<project>/build-log.json`) _(Slice B)_
- [x] Diversification signal — `canvas_create` (and `list_structures` with a `projectId`) surface the last 5 log entries + a computed "differ on ≥ 1 axis" hint; advisory, never blocking _(Slice C)_
- [x] Provenance stamp — canvas metadata records which structure / preset / seed produced it (stamped in Slice A, extended by `apply_preset` + logged in Slice B, shown on the viewer detail page in Slice C)

### Phase 12 — Cliché & craft guardrails (v1.2)

`canvas_evaluate` (Phase 6) scores *craft* — contrast, spacing scale, type scale, structure. It says nothing about *cliché*: the visual tells that mark a design as machine-made. Several of these are mechanically detectable on the scene graph, and because framesmith renders, it can confirm them instead of guessing. Add a `cliche` category alongside the craft checks, plus an honest-content rule so mockups stop shipping invented data.

- [x] `cliche` evaluation category in `canvas_evaluate` — flags the recurring machine-made tells (weight 15; each issue tagged with a `tell` discriminator; advisory warning/info)
- [x] Detectable tells (scene-graph + render): default purple / indigo accent hue, gradient / glow overuse, fake browser / phone / IDE chrome (traffic-light-dot frames), the hanging "tag-left / heading-right" header
- [x] Honest-content check — flag fabricated-looking metrics / testimonials / logos in placeholder copy; suggest a labeled placeholder convention ("metric to confirm" + neutral block) instead
- [x] Auto-fix ops where mechanical (swap a *known-default* purple accent → neutral, delete a fake-chrome strip), consistent with Phase 6 `canvas_autofix`; taste tells (gradient/glow, hanging header, fabricated copy) are suggestion-only
- [x] Genre-aware loosening — `RELAXED_BY_GENRE` map; genre from `provenance.genre` (Phase 30; originally `provenance.preset`) or an explicit `genre` option (today `material` relaxes the purple gate)
- [x] Guidelines update — `docs/GUIDELINES.md` "Cliché & craft" section + `canvas_evaluate` / `canvas_autofix` tool descriptions steer authoring away from the tells up front

_Full spec-driven breakdown in [`docs/specs/PHASE-12-SPEC.md`](docs/specs/PHASE-12-SPEC.md). Phase 12 complete._

### Phase 13 — Structured critique & auto-revision (v1.3)

The LLM-judge mode (Phase 6) returns a 0–100 score and free-text strengths / weaknesses — a vibe check, not a reproducible rubric, and nothing closes the loop automatically. Move the judge to a fixed multi-axis rubric with a per-axis floor, and let a low axis trigger a revision pass rather than just reporting it.

- [x] Fixed critique rubric — five axes (hierarchy, execution, specificity, restraint, variety), each scored 1–5 with a rationale, instead of one opaque number; derived 0–100 overall (`round(mean/5*100)`)
- [x] Revision threshold — any axis below the `floor` (default 3, overridable / `FRAMESMITH_CRITIQUE_FLOOR`) sets `needsRevision` + names the specific `failingAxes`
- [x] Closed loop — opt-in `canvas_revise` tool: judge → revise the failing axes via targeted `batch_design` ops → re-judge, bounded (≤3 passes), stop-on-pass/cap/no-improvement, reverts a regressing or malformed pass
- [x] Stamp the verdict — `canvas.metadata.critique` (full rubric) + a compact `{ critiqueOverall, needsRevision }` on the per-project build log, auditable over time
- [x] Keep the rubric pluggable alongside the existing heuristic categories — the deterministic Phase 6/12 categories run unchanged in `llm` mode; judging + revising are pluggable per-provider (since Phase 34 slice A, one `providers` table)

_Full spec-driven breakdown in [`docs/specs/PHASE-13-SPEC.md`](docs/specs/PHASE-13-SPEC.md). Phase 13 complete._

### Phase 14 — Ecosystem (v1.4)
- [x] Web-based canvas viewer (read-only UI to browse designs)
- [x] Image generation integration (placeholder images via AI) — Phase 34 slice C, `generate_image`
- [ ] HTTP transport for remote access
- [ ] VS Code extension (preview pane)
- [ ] Import from Figma (partial)
- [ ] Community style guide marketplace
- [ ] Plugin system for custom node types

### Phase 15 — Agent onboarding (from issue #64)

A fresh agent connection gets tool names and schemas but no *model* of how to use them together — the hierarchy, the layered `$token` system, "read the guidelines first," and the current sharp edges all had to be learned by trial and error in a real dogfooding session. Close the gap so the operating model loads up front, plus fix the concrete bugs that produced wrong/empty results.

- [x] Server `instructions` block — orient any client on connect with zero tool calls: hierarchy + how to scope to a repo, the `$token` model, "read `framesmith://guidelines` first," and the current gotchas
- [x] Idempotent `init` tool — bind the repo, scaffold convention projects (Foundations + UI), return *live* IDs + workflow cheatsheet + gotchas (a tool, not docs, because `canvas_bind` re-keys IDs); core in `bind.ts` (`initWorkspace`), thin handler in `index.ts`
- [x] Fold gotchas into `framesmith://guidelines` + the relevant tool descriptions — a "Sharp edges" section in GUIDELINES.md (bind re-keys IDs, record `batch_design` nodeIds, typography `$token` resolves fontSize only, prefer structured gradient/shadow, `import_design_md` best-effort, `apply_preset` preserves inherited tokens). Per-tool one-liners landed with their fixes: `canvas_bind` re-key callout, `import_design_md` schema, `apply_preset` preserve note. (The original `screenshot` / `canvas_move` gotchas were resolved by the bug fixes, so no caveat needed there.)
- [x] Bug: structured `gradient` / `shadows` given a CSS string crash `screenshot` — renderer now coerces a CSS string to a raw `background` / `box-shadow` and falls back to `fill` on a malformed structured value instead of throwing
- [x] Bug: `canvas_move` on a bound repo doesn't relocate the on-disk JSON — `writeCanvasToDir` now drops the stale path and rewrites under the target project's subdir
- [x] Bug: `import_design_md` lossy on colors / typography / radius — parser now accepts list / table / `name: value` token formats per section (not just `**Name** (\`#hex\`)`), honors explicit named spacing instead of injecting a default scale, and broadens section-heading matching; accepted schema documented in the tool description + README
- [x] Bug: `apply_preset` clobbers inherited spacing tokens — `applyPresetTokens` now preserves tokens the canvas only resolves through inheritance and reports them as `preservedFromDesignSystem`
- [x] Bug: `canvas_evaluate` flags a true 4.49…:1 ratio that displays as "4.5:1" — ratio now rounded to 2 decimals before comparison + display (the `<` operator was already correct)
- [x] Ergonomics: `batch_design` returns a `{ varName: nodeId }` map — each node-creating op (I/C/R) tags its result with the bound variable; the handler assembles the map. Plus a louder `canvas_bind` re-key callout in its own tool description (it was already in the server `instructions` + `init`)

### Phase 16 — Faithful parity (from issue #77)

A hand-built canvas comes out as a *look-alike*, not the exact reference: declared fonts silently fall back to the system stack, the icon set doesn't cover Material-style systems, form controls get faked from frames + ellipses, and a data table costs ~80 hand-placed nodes. Close the parity gaps so a canvas can reproduce what ships. (The discoverability slice of #77 — surfacing Lucide + text props, Chrome launch hardening — shipped separately in PR #79.)

- [x] Fonts by name — a family named in a typography token or node renders in that face: Google Fonts resolution at write-time + a cache-first render backstop (`~/.framesmith/fonts/`), css2 stylesheet URLs accepted by `set_fonts`, `typography.body.fontFamily` becomes the document default; unresolvable families degrade to fallback + an explicit warning, never silently
- [x] Material Symbols — second bundled icon set via `icon: "material:<name>"` (+ `iconStyle`: outlined/rounded/sharp); unprefixed names stay Lucide
- [x] Input primitives — `toggle`, `checkbox`, `radio`, `select` node types with `checked`/`value`/`disabled`, styled from `$tokens` with neutral fallbacks
- [x] Component-level structures — `apply_structure` stamps `kind: "component"` scaffolds (`data-table`, `form-field`, `toolbar`, `stat-card`, `toggle-row`) under a `targetId` with re-keyed IDs + an ID map; page structures unchanged
- [ ] Every capability discoverable from the MCP surface (docstrings, server instructions, GUIDELINES) — the Phase 15 lesson, enforced per-slice

_Full spec-driven breakdown in [`docs/specs/PHASE-16-SPEC.md`](docs/specs/PHASE-16-SPEC.md). Phase 16 complete._

### Phase 17 — Import from implementation (from issue #78)

A screen that already ships must be hand-redrawn (~80 nodes for a table) to exist as a design — never exact, and itself the reverse-engineering design-first should kill. Add the reverse of `export`: implementation → editable, token-mapped canvas, plus drift detection that keeps the design-of-record honest. Lossy by design — every import returns a mapping report (snapped vs literal vs dropped); the report is the contract, not pixel-perfection.

- [x] `canvas_import_html` — HTML/Tailwind snippet (+ optional CSS) → canvas via a Puppeteer computed-style DOM walk (no jsdom/parse5); flatten knobs (collapseWrappers / mergeTextRuns / dropInvisible / maxDepth); controls map to Phase 16 primitives, recognized SVGs to icon nodes
- [x] Token re-mapping — Tailwind utility classes map to intent directly (`bg-surface` → `fill: "$surface"`, `gap-4` → 16, custom utilities via a supplied theme); computed values snap to the design system (nearest-color within tolerance, scale snapping for spacing/radius/fontSize); ties and unsnapped literals reported, never guessed
- [x] `canvas_import_url` — live page import (viewport / selector / waitFor / auth in a throwaway incognito context, auth never persisted); computed fonts feed the Phase 16 resolver
- [x] `canvas_sync_from_url` — ephemeral re-import + `canvas_diff` → drift percentage + diff image; the CI failure pattern documented (not shipped)

_Full spec-driven breakdown in [`docs/specs/PHASE-17-SPEC.md`](docs/specs/PHASE-17-SPEC.md). Phase 17 complete (v1.4.0)._

### Phase 18 — Structural reconstruction (from issue #92)

The import's styling layer is proven (token-mapped colors, real fonts, recognized icons) but structural layout flattens: `<table>` loses its columns, CSS grid degrades to a stack, centered/`max-width` containers spread full-bleed — and app UIs are dominated by exactly those shapes. Reconstruct layout semantically where the mechanism is known, geometrically where it isn't, and report which path each container took. A wrong reconstruction is worse than an honest stack — guards stay conservative.

- [ ] Hygiene + groundwork — kill the bogus-`$ref` warning class (revert to the computed value when ground truth exists; border-utility blocklist); walker captures the layout signals (bottom borders, max-width, auto margins, grid template/spans)
- [x] `<table>` semantics — table/tr/td → vertical frame of horizontal row frames with proportional (percentage) cell widths, thead/tbody unwrapped, row dividers as hairline frames
- [x] Grid + centered containers — computed `grid-template-columns` → rows of proportional columns (spans honored); `margin: auto` / `max-width` / flex-center → centered frames at their real width instead of full-bleed stretches
- [x] Geometry-clustering fallback + `report.layout` — children's computed rects cluster into row/column structure when no semantic pass applies; every reconstruction (or honest `stack-fallback`) recorded in the report

_Full spec-driven breakdown in [`docs/specs/PHASE-18-SPEC.md`](docs/specs/PHASE-18-SPEC.md)._

### Phase 19 — Viewer refresh (surface the full feature set)

The viewer predates Phases 12–18 + the v1.6.0 cliché expansion: it renders the *output* of all that work but exposes almost none of the *intelligence*. Bring the human review surface up to the current engine — quality, design system, import/drift, variety — all read-only.

- [x] Quality panel — fast (Chrome-free) `canvas_evaluate` on the detail page: score, category bars, issue list with `tell` badges + suggestions, click-to-highlight nodes (reuses `data-node-id`); gallery score badge
- [x] Design-system panel — resolved tokens as swatches / type scale / spacing / radius, with inheritance attribution (which layer each token came from)
- [ ] _Deferred_ — Import / provenance / drift panel. The high-value piece (drift) serves a CI-style "did the build match the design?" workflow that isn't current usage; real import use is corrective snippet paste via `canvas_import_html`, where the agent already reads the report. Spec retained as a ready pickup if drift-checking becomes a workflow.

_Full spec-driven breakdown in [`docs/specs/PHASE-19-SPEC.md`](docs/specs/PHASE-19-SPEC.md). Slices A + B shipped; Slice C deferred._

### Phase 20 — Generative taste (pattern library + craft guidance + relentless loop)

framesmith catches slop but doesn't yet proactively produce taste: from a blank canvas the agent invents layout from nothing and often lands on generic results. It has the judge half (evaluate / autofix / revise) without a strong generate half. This phase elevates the existing structures system into a vetted pattern library, adds the positive craft "do's" to complement the cliché "don'ts", and makes generate → evaluate → revise the default — so a from-scratch request produces a non-slop design without needing an external reference.

- [x] Pattern library — expanded `src/structures.ts` to 11 vetted page archetypes (added dashboard, auth, pricing, settings, onboarding; landing≈marquee-hero, data-screen≈split-workbench/catalogue) + elevated the existing ones to the bar
- [x] Craft guidance — a "Designing with taste" section (focal point, hierarchy, type + spacing scale, restraint, pattern-first) on the agent surfaces (GUIDELINES + INSTRUCTIONS + cheatsheet), paired with the anti-slop tells
- [x] Relentless loop — the core loop on every agent surface now reads generate → evaluate → fix/revise → repeat until > 95 with no cliché tells before presenting
- [x] Library quality gate — `test/unit/test-patterns.ts`: every page structure regression-tested to > 95 with zero cliché tells across all 5 presets (default/dark/light/material/minimal)

_Full spec-driven breakdown in [`docs/specs/PHASE-20-SPEC.md`](docs/specs/PHASE-20-SPEC.md). Built across PRs; Slices A (library + gate) and B/D (guidance + loop) shipped._

### Phase 21 — Point-and-tell feedback (v1.8)

Machine critique flows to the agent as structured data; human critique arrives as prose the agent must re-ground by guessing ("the third card — no, the other one"). The viewer already knows which node every pixel belongs to (`data-node-id` on every rendered element, same-origin iframes) — let the human click an element, type a note, and have it land as `{ nodeId, comment }` the agent reads through a tool. The inverse of `canvas_evaluate`: point-and-tell instead of describe-and-hope.

- [x] Data model + core — `FeedbackEntry` on `canvas.metadata.feedback[]` (node-anchored or canvas-level, snapshot for orphan resilience), pure `src/feedback.ts`, persistence on both backends (global + repo write-back)
- [x] Agent tools — `get_feedback` (open comments + node context, `orphaned` flag) / `resolve_feedback` (per-id results, resolution note); `ensureFresh` delivers viewer-written comments to the running server without restart
- [x] Viewer comment mode — click-to-anchor with ancestor breadcrumb re-scoping, popover, Feedback inspector tab with click-to-highlight + user-side resolve/delete
- [x] Loop integration — `openFeedback` count on `canvas_list`/`canvas_evaluate` (+ `init` workspace total); the evaluate `directive` stays blocking while feedback is open — the operating contract: open feedback blocks present, same bar as open inspector comments
- [x] Review by someone else — `share_review` / `framesmith share` / the viewer's **Share for review**: one HTML file to send, and `import_feedback` for the comments that come back

_Full spec-driven breakdown in [`docs/specs/PHASE-21-SPEC.md`](docs/specs/PHASE-21-SPEC.md). All slices shipped — Phase 21 complete._

### Phase 22 — Data-dense product screens (v1.9)

Eight issues from one dogfooding session (a financial dashboard: #129–#136) share a root cause — framesmith is tuned for marketing pages, while product screens are where design tooling gets used. Close the set: product-grade rendering primitives, an evaluator calibratable to data-dense genres, and authoring ergonomics that scale to 300-node canvases.

- [x] Slice A — rendering primitives: per-side borders (`borderTop`…, style solid/dashed/dotted) + `strokeDasharray` on paths (#131, #132)
- [x] Slice B — query + autofix: `find_nodes` (property/text/name → ids + paths), `canvas_autofix apply: true` + array-padding fixes (#136, #133)
- [x] Slice C — evaluator calibration: `dashboard` genre (now `data`, with `dashboard` kept as its alias) relaxes honest-content; type-scale pinning from typography tokens; directive/llm-gate docs (#135)
- [x] Slice D — fonts: generic aliases (mono/sans → CSS generics), stylesheet-URL family label honored, authoring-time unresolved-family warning (#134)
- [x] Slice E — components: `create_component` (promote subtree) + `copy_nodes` (cross-canvas, defs travel) (#130)
- [x] Slice F — charts: data-driven `chart` node (line + bar, multi-series, domains, gridlines/labels); dashboard pattern refresh (#129)

_Full spec-driven breakdown in [`docs/specs/PHASE-22-SPEC.md`](docs/specs/PHASE-22-SPEC.md). All slices shipped — Phase 22 complete._

### Phase 23 — Design gate integrity (v1.10)

Downstream teams use canvases as a design gate, and two incidents from one session (#148, #149) show the gate can't keep its own promise: canvases silently drift from the shipped view (a radiogroup that was never built; a STATUS column that no longer exists), and approvals reference canvases by name — a point-in-time judgment recorded as a permanent, unversioned fact. Give the gate something falsifiable: a stable content hash per canvas, a structural drift report against the live view, and a CLI so CI fails loudly instead of waiting for a human to notice.

- [x] Slice A — version hash: `canvasVersionHash` (canonical SHA-256 over design content), `canvas_version` tool with `expectedHash` check, surfaced on `canvas_list`/`export` (#149); #217 follow-up: the hash covers the RESOLVED tokens (workspace → project → canvas), so an inherited design-system edit moves every inheriting canvas's hash — new `sha256r:` format, legacy `sha256:` approvals still verify with a warning, `verify` without `--hash` is exit 2 (never a skip)
- [x] Slice B — structural drift: pure `computeStructuralDrift` engine (missing-in-page / missing-in-canvas / control-mismatch / table-mismatch) + ephemeral `canvas_check_drift` tool (#148)
- [x] Slice C — CLI: `framesmith check-drift` / `framesmith verify` subcommands with CI-friendly exit codes (#148, #149)
- [x] Slice D — agent surfaces: drift-check-before-designing workflow in INSTRUCTIONS/GOTCHAS/GUIDELINES/README + discoverability guards

_Full spec-driven breakdown in [`docs/specs/PHASE-23-SPEC.md`](docs/specs/PHASE-23-SPEC.md). All slices shipped — Phase 23 complete._

### Phase 24 — Every state, every string (v1.11)

framesmith designs the happy path of a single static frame with ideal data — but real UX quality lives in the empty table, the loading skeleton, the form error, and the name that's too long for its cell. Make screen states first-class (linked variant canvases, one call to clone, viewer chips) with an evaluator that *demands* coverage on data-bearing screens, and make content robustness mechanical (`canvas_stress`: hostile-but-realistic content perturbations → exactly what clipped or overflowed, by node id).

- [x] Slice A — variants: `metadata.variant` links + `canvas_add_variant` (clone, re-keyed IDs, idMap) + `canvas_list` rollups + viewer state chips
- [x] Slice B — loading/empty primitives: `skeleton` node type (token-derived, static in screenshots) + `empty-state` / `skeleton-table` / `skeleton-card` scaffolds
- [x] Slice C — coverage teeth: new `coverage` evaluate category — data-bearing screens warn per missing empty/loading (error for forms), directive-blocking
- [x] Slice D — stress testing: `src/stress.ts` perturbation engine (long-text / i18n / big-numbers / empty / many) + `computeLayout` overflow capture + `canvas_stress`
- [x] Slice E — agent surfaces: "design every state" + "stress before present" in the workflow, GUIDELINES section, discoverability pins

_Full spec-driven breakdown in [`docs/specs/PHASE-24-SPEC.md`](docs/specs/PHASE-24-SPEC.md). All slices shipped — Phase 24 complete._

### Phase 25 — Craft depth: type & color (v1.12)

The design-quality cluster's typographic + chromatic half (points 3, 4, 7, 8, 9, 10, 11): the token system gets generative and typographically serious. Fix the typography-token lie ($refs resolve fontSize only), make numerics/measure/tracking craft defaults, derive scales from a ratio and full dual-theme color systems from one seed (perceptual OKLCH ramps, matched neutral, status colors), render + verify contrast in BOTH themes (APCA advisory, WCAG 2.2 gate), and catch token detachment + ad-hoc motion.

- [x] Slice A — typography correctness: full $token resolution (weight/family/lineHeight/letterSpacing), tabular numerals, measure + tracking checks
- [x] Slice B — `generate_scale`: modular type + paired space tokens from a named ratio, optional fluid clamp() forms
- [x] Slice C — `src/color-system.ts` + `generate_color_system`: one seed → OKLCH ramps 50–900, matched neutral, status colors, semantic mapping
- [x] Slice D — dual theme: sparse `dark` token layer, theme param on render/evaluate/viewer, both-mode contrast + APCA info
- [x] Slice E — token-detachment lint (literal = token → $ref autofix) + motion token category
- [x] Slice F — agent surfaces: "derive, don't hand-pick" workflow + discoverability pins

_Full spec-driven breakdown in [`docs/specs/PHASE-25-SPEC.md`](docs/specs/PHASE-25-SPEC.md). All slices shipped — Phase 25 complete. Phase 26 ("Beyond one canvas") takes the cluster's remainder: grid authoring, project-level consistency, multi-screen flow critique._

### Phase 26 — Beyond one canvas (v1.13)

The design-quality cluster's final third (points 5, 6, 12): everything framesmith enforces is per-canvas, but products are SETS of screens. Author real CSS grid (bento/editorial compositions stop being flex approximations), evaluate the project (cross-screen radius/accent/token drift, hand-copied shells, a state-coverage table — advisory; the per-canvas directive stays the only gate), and critique the flow (one multi-image LLM pass scoring navigation/terminology/state-visibility/hierarchy consistency across up to 8 screens).

- [x] Slice A — grid authoring: `layout: "grid"` + `gridColumns` templates + `gridColumn`/`gridRow` spans + responsive collapse; `bento-grid` rebuilt on real grid
- [x] Slice B — `project_evaluate`: per-screen roll-up + cross-screen checks (radius/accent drift, token-adoption outliers, hand-copied chrome → create_component path, coverage table)
- [x] Slice C — flow critique: `judgeFlow` multi-image rubric (mode "llm", capped + skipped-reported, stub-testable)
- [x] Slice D — agent surfaces: grid vocabulary + "finish the module with project_evaluate" + discoverability pins

_Full spec-driven breakdown in [`docs/specs/PHASE-26-SPEC.md`](docs/specs/PHASE-26-SPEC.md). All slices shipped — Phase 26 complete, and with it all 12 points of the design-quality cluster (Phases 24–26)._

### Phase 27 — The wow factor (v1.14)

The release-dogfood review showed the ceiling: every gate green, and the output still reads competent instead of beautiful. Phases 12–26 are subtractive (they find defects); this phase makes the *starting points and generators* encode the ceiling — a design language with personality, an archetype library at reference quality, a usability layer beyond contrast, and the vision critique as the standard final polish. Deterministic, keyless, reproducible by any agent — not a hand-polished demo.

- [x] Slice A — `generate_design_system`: seed + personality (technical / editorial / soft / data-dense) → color system + curated font pairing + tracking/leading discipline + radius & density stance + `$elevation.*` shadow tokens (with dark override) + motion defaults
- [x] Slice B — archetype raise: shell with grouped nav/account row/topbar; stat-card with eyebrow + tabular value + delta chip (+ optional sparkline); data-table with avatar/status-dot cells; charts with labeled axes; settings with sections + footer save bar; `skeleton-stat-card` + un-skeletoned-region coverage warning
- [x] Slice C — usability: hit-target floor (WCAG 2.5.8), label association, vague action copy; `:focus-visible` rings on controls (viewer-only, screenshots stay deterministic)
- [x] Slice D — operating contract + proof: personality/final-polish workflow on the agent surfaces; the same demo pipeline re-run as the before/after release story

_Full spec-driven breakdown in [`docs/specs/PHASE-27-SPEC.md`](docs/specs/PHASE-27-SPEC.md). All slices shipped — Phase 27 complete: the demo pipeline re-run on the same seed ends with every screen at 98–100, stress CLEAN, the roll-up COHERENT, and screens that read like a product team built them._

### Phase 28 — Dataviz vocabulary (v1.15)

The reference-caliber attempt (2026-08-10) proved today's toolkit reaches a top-tier ops dashboard — at score 94, through eight hand-carried workarounds. This phase turns each workaround into vocabulary: the color families every data screen needs, the chart kinds the reference leaned on, an evaluator that recognizes dashboard language instead of fighting it, and the micro-pattern scaffolds dashboards repeat. Acceptance is literal: the attempt re-run with zero dodges at ≥ 95, light and dark.

- [x] Slice A — the color range: `$chart-1`…`$chart-6` categorical tokens (hue-walked from the seed, ≥ 3:1 on both themes' surfaces) + the `-tint` layer (`accent-tint` / `success-tint` / … paired with their text-tuned inks, AA both themes)
- [x] Slice B — dataviz primitives: donut chart kind (data-bound segments + center value slot), bar `highlight` + in-SVG gradients, sparkline kind
- [x] Slice C — evaluator vocabulary: token-ref exemptions for `$chart-*`/`$*-tint` on the accent-hue and gradient tells, aspect-ratio guard on fake-chrome, the KPI stat-signature exemption on the eyebrow census, `detectTable` three-row minimum
- [x] Slice D — micro-pattern scaffolds (`kpi-card`, `status-chip`, `segmented-control`, `breadcrumb`, `initials-avatar`) + the zero-dodge attempt re-run as proof

_Full spec-driven breakdown in [`docs/specs/PHASE-28-SPEC.md`](docs/specs/PHASE-28-SPEC.md). All slices shipped — Phase 28 complete: the reference attempt re-ran with every workaround deleted at score 95 in BOTH themes (the first attempt had no dark story at all), and the diff between the two attempt scripts is the phase's changelog._

### Phase 29 — Commerce fluency (v2.1)

The checkout attempt (2026-08-15) asked whether v2.0.0 holds on a screen type deliberately unlike a dashboard. It reached score 97 with a clean stress run — but only by declaring `genre: "dashboard"` on a checkout page (77 without it; that one tell was the whole gap), after hand-repairing a generated design system that had been overruled by inherited tokens, and after fixing scaffold font sizes that were never on the generated scale. This phase turns each workaround into vocabulary and retires the advisories that cannot be acted on. Acceptance is literal: the checkout re-run with no dodges at ≥ 95, light and dark.

- [x] Slice A — commerce vocabulary: a `commerce` genre relaxing `honest-content` for transactional screens (scoped away from marketing pages), plus a retail-copy guard so "30-day guarantee" stops reading as a section-number eyebrow
- [x] Slice B — generator preservation: field-wise typography merge so a preserved size never drops the personality's face, a `designSystemConflicts` report distinct from ordinary preservation when the kept token is one the generator's own semantic vocabulary owns (colors + type roles), and an explicit `preserveInherited: false` opt-out
- [x] Slice C — scaffolds on the system: every structure references type roles instead of literal pixel sizes, every component scaffold survives long-text and i18n, and one regression test stamps them all
- [x] Slice D — advisory honesty: the unsatisfiable sibling-padding check removed outright (it fired on correct designs and relocated rather than resolved), spacing variety recalibrated against the canvas's declared scale, the directive no longer withholding readiness when nothing blocking remains, and — carried over from slice C's type-role work rather than scoped here — the eyebrow/heading cliché thresholds made scale-relative so they still recognize sections under a personality's own type scale
- [x] Slice E — renderer and capture: `responsive: "fixed"` withdrawn from the scene-graph vocabulary (it was documented for four releases while the renderer never read it — a false opt-out, since the two real hints are both opt-in and a hint-less container already never reflows), and `screenshot` gained a `fullPage` option to capture a design taller than its artboard (default off, so existing captures stay byte-identical). The spec's third item, an oversized-artboard duplicate page band, did not reproduce under two controlled attempts and is recorded here as not reproducible rather than fixed.

All five slices are merged, and the acceptance proof has been run: the checkout was rebuilt from the same inputs with none of the four workarounds and scored 100/100 with a clean stress run in both the light and dark themes, against a 77 baseline. The phase is closed.

_Full spec-driven breakdown in [`docs/specs/PHASE-29-SPEC.md`](docs/specs/PHASE-29-SPEC.md). Deliberately out of scope: a checkout archetype and a product-image primitive (craft work that belongs on top of a correct evaluator), and flow-shaped state coverage (a larger design question)._

### Phase 30 — The mobile surface (v2.4)

The mobile attempt (2026-09-07) built one iOS screen end to end on v2.2.0 and got 100/100, READY TO PRESENT, without a single mobile check running: the touch-target rule only looks at form controls, and the screen had none. Mobile today is a screen size, not a surface. This phase gives a canvas a declared `type` (`web` or `mobile`), separates it from genre and preset so the three declarations stop colliding, and builds the three layers a surface needs: rules that judge a phone, vocabulary to build one, and starting points. Acceptance is literal: the attempt screen rebuilt from a mobile archetype, CLEAN with every tap target a primitive.

- [x] Slice A — untangle the declarations: genre gets its own field so `apply_preset` stops overwriting it, every stored canvas keeps its verdict through a legacy read, and `data` becomes the canonical purpose genre with `dashboard` as its alias
- [x] Slice B — the type axis: `metadata.surface` with one device profile (`iphone-390`), `canvas_create({ type })` and `canvas_set_type`, a ruleset table keyed by type, genre and preset that composes by union and can turn rules on, a `surface` report on every evaluation, and a mobile type scale from `generate_design_system`
- [x] Slice C — the mobile ruleset: 44px targets as an error on every control (the slice D primitives joined it), safe areas, a type floor, undeclared phone-width canvases told to declare, hand-built tap targets and multi-column prose named as advisories, and stress that knows the type
- [x] Slice D — vocabulary: `fixed` / `sticky` positioning with the renderer reserving room for pinned chrome, a root that grows with long content (closing slice C's long-screen gap), the `status-bar`, `home-indicator`, `nav-bar`, `tab-bar`, `button`, `list-row` and `sheet` primitives, the primitives joining the 44px target rule, `mobile-tab-bar`, and pinned bars in the safe-area rule (`safeArea` on the root landed in slice B)
- [x] Slice E — starting points: anatomy and realisation on structures, resolution by canvas type, six mobile realisations, and the pattern gate extended to them
- [x] Slice F — the viewer: thumbnails at the artboard's real proportions and a device frame with a safe-area overlay
- [x] Slice G — the acceptance re-run: Ridgeline Today rebuilt from `dashboard-mobile` in 33 nodes (93 by hand), 100/100 and READY in fast and detailed mode with no dark-theme finding, `canvas_stress` CLEAN, every tap target a primitive, pinned as `test/e2e/test-ridgeline.ts`; the re-run surfaced two render defects, fixed here: large type now scales against the artboard's own width (a phone's titles rendered at 60%, under the body), and chart tick labels no longer stretch with the plot

All seven slices are merged and the acceptance re-run passed. The phase is closed.

- [x] Follow-up — `link` and `text-input` join the mobile 44px touch census. Phase 31 slice B added both primitives for app screens; on a phone canvas they are not measured today, so a 32px text-input passes silently (done in Phase 32 slice E: both are measured, and `text-input` gained `size: "lg"`, 44)
- [x] Follow-up — overlay controls on a phone. Phase 31 slice E's `modal` close button and actions (32px) and `toast` action (24px) are drawn at fixed pointer sizes and are not in the mobile 44px touch census, so a modal on a phone canvas passes silently; meeting 44px needs a size option on the overlay (render never depends on type), and the census then measures it. Until then the docs send phone dialogs to `sheet` (done in Phase 32 slice E: `controlSize` on `modal` and `toast`, measured at 44 on a phone)

_Full spec-driven breakdown in [`docs/specs/PHASE-30-SPEC.md`](docs/specs/PHASE-30-SPEC.md). Deliberately out of scope: an Android profile, tablet and other types, a tappable flag on frames, a thumb-reach rule, interaction and flows, mobile import, and mobile commerce archetypes (those come next, on the anatomy/realisation split this phase creates)._

### Phase 31 — The desktop-app surface (v2.5)

Run on its own viewer (2026-11-08), framesmith scored every page's usability 100 with zero findings: the viewer has a 17px Back link and 21 click targets that are plain spans, but the web hit-target rule only measures form controls. Meanwhile page rules misfired on the app: the sidebar project list read as a data table, the dense 13/14px type steps failed the scale ratio, and the projects' identity dots counted as competing accents. framesmith judges an application as if it were a marketing page, and has no words for what makes it an application. This phase adds a third type, `desktop-app` (a tool you work in, in a browser or a native window), with the vocabulary, rules, layouts, overlays and element states an app needs. Acceptance is literal: the viewer itself rebuilt as canvases, CLEAN, with every click target a primitive.

- [x] Slice A — the type: `desktop-app` with a 1440×900 window profile, a ruleset that switches off the type-scale ratio, the WCAG 2.5.8 spacing exception on the 24px floor (web and desktop-app; mobile keeps its 44px rule) and navigation lists that never read as tables (every type), evaluate and import results an agent can read (repeated findings fold, keeping every fix), type-aware generation with state and control-color tokens, and the baseline canvases committed as fixtures
- [x] Slice B — vocabulary: a 24px `button` with an accessible name, `link`, `text-input`, `nav-item`, `tabs`, `tree-row`, `menu-row`, `property-row` and `divider`, plus identity dots that never count as accents (moved here from slice A: it keys on `nav-item`)
- [x] Slice C — app rules: every click target measured, hand-built targets named, icon-only actions named, one current item per navigation group, a dense type ladder, row rhythm, honest truncation (a tablist whose every label is truncated included), one primary per region, the declaration matching the window, and form coverage counting text-inputs
- [x] Slice D — panes: resolution for any number of types, six desktop-app realisations (workbench, list-detail, editor-inspector, browser, dashboard, settings) and the `data-table-app` / `skeleton-table-app` components under the pattern gate, scrolling panes that stress reads as scrolling, and stress runs that triple app rows and card grids
- [x] Follow-up — the web scaffolds' tint tokens (`success-tint` and the rest) are seeded dark and survive a later light `apply_preset`, as `accent-tint` did before Phase 31 slice D stopped seeding it; derive them from the applied palette instead (done in Phase 32 slice C)
- [x] Slice E — overlays: one overlay layer at the root with a fixed ladder, and the `tooltip`, `popover`, `menu`, `modal`, `toast` and `drawer` primitives, with overlay screen states as variants
- [x] Slice F — overlay rules: one modal, text-only tooltips, no large tables in modals, overlays inside the viewport, nothing under a scrim, and advisories on stacked toasts, error toasts and dangling anchors
- [x] Slice G — element states: hover, focus, pressed and disabled as a primitive property (and on the items of tabs, tab-bar, nav-bar, modal and toast), drawn from state tokens; focus is a 2px ring at a 2px gap, disabled renders in the on-surface colour, and `state: "disabled"` counts as disabled in the 24px census and the primary count
- [x] Follow-up — a disabled control inside a component instance renders undimmed, because instances render after variable resolution (`resolveInstance`); resolve instance subtrees too, so `disabled` and `state` dim inside components as they do outside (done in Phase 32 slice B)
- [x] Slice H — state checks: focus rings, active indicators, disabled renders and control boundaries checked analytically on every interactive primitive, without being drawn, in each theme; text inside a disabled target is exempt from text contrast on every type
- [x] Follow-up — `select` is not in the boundary check, though its `$border` is its only boundary too; and `tree-row` and the contained `tabs` draw no indicator mark when active (a tint and a heavier weight only), so the active-indicator check has nothing to measure on them (done in Phase 32 slice D: `select` and an active `tree-row`'s new bar are measured; contained tabs stay unmeasured by decision, documented)
- [x] Slice I — the acceptance re-run: the viewer's gallery, detail with inspector and archive rebuilt as canvases, with the comment popover and delete-confirm states and the empty archive, all six CLEAN in fast and detailed mode in both themes with a CLEAN stress run, and the six baseline defects fixed (`test/e2e/test-viewer-rebuild.ts`); detailed evaluate now lays out in the design system's own fonts, and a drawer or a scrolling popover reads as scrolling under stress
- [x] Follow-up — a misspelt `$token` in a non-colour prop (`gap: "$space-xxs"`, which does not exist) resolves to nothing and evaluate says nothing; the slice I rebuild caught one only through its own resolved-tree check. Warn on any `$ref` the merged tokens do not define (done in Phase 32 slice C)
- [x] Follow-up — `nav-item.count` is not a stress slot, so a sidebar count of "999+" is never exercised; add it (and `tabs.items[].count`) to the big-numbers perturbation (done in Phase 32 slice D)

All nine slices are merged and the acceptance re-run passed. The phase is closed.

_Full spec-driven breakdown in [`docs/specs/PHASE-31-SPEC.md`](docs/specs/PHASE-31-SPEC.md). Deliberately out of scope: porting the viewer's code, anchored overlay rendering, keyboard behaviour, narrow-window collapse, the command palette and bulk-selection variants, importer work, and desktop-app rules on web._

### Phase 32 — Follow-ups (v2.5)

Phases 30 and 31 closed with seven follow-ups open, and five of them are quiet false passes: evaluate says READY on a disabled button that renders undimmed inside a component, on a misspelt `$token` the renderer drops, on a `select` border at 1.46:1, and on a phone screen whose links, text inputs and dialogs are never measured. Reproducing them found more: contrast and spacing never look inside a component instance at all, and seeded dark tints and `danger` survive a light preset. This phase clears every follow-up, and first moves the 140 root-level tests into folders that set their tier, so the fixes land in the new layout.

- [x] Slice A — tests in folders: `test/unit`, `test/browser`, `test/e2e` and `test/manual` set the tier, a Chrome guard on `test/unit` proves it at run time, tests are type-checked under `strict`, and files are named by subject, not phase or issue
- [x] Slice B — one tree: instances expanded and resolved once, so the renderer and every rule (contrast, spacing and cliché included) see the same thing inside a component, and findings there name the instance
- [x] Slice C — tokens: an `unknown-token` warning for any `$ref` the merged tokens do not define or that is the wrong kind, with a rename autofix when only one name is close; copy props never resolve; tints and `danger` derive from the applied palette, on new stamps and on canvases holding the old seeds
- [x] Slice D — desktop-app checks: `select` gets a `$border-strong` boundary and joins the boundary check, an active `tree-row` draws a bar the indicator check measures, and stress widens `nav-item` and `tabs` counts
- [x] Slice E — phone targets: `link` and `text-input` (with a new 44px `size: "lg"`) join the 44px census, and `modal` and `toast` take a `controlSize` the census measures

_Full spec-driven breakdown in [`docs/specs/PHASE-32-SPEC.md`](docs/specs/PHASE-32-SPEC.md). Deliberately out of scope: a test framework, splitting `src/index.ts` and `src/evaluate.ts`, rewriting "Phase N" comments in `src/`, cross-instance autofix, and an indicator bar on contained tabs._

### Phase 33 — Viewer redesign, ported (v2.6)

Phase 31 rebuilt the viewer as canvases and left the code alone. A design pass on 2026-11-24 redrew those seven screens (gallery, detail with its menu, comment and delete states, archive and its empty state), each clean in both themes, and they are committed under `.framesmith/viewer-redesign/`. This phase ports them into the viewer: neutral chrome that follows the system's light or dark setting, real thumbnails scored against the evaluator's bar, an inspector that leads with what holds a design back, and live updates that cover thumbnails, scores and comments, not only the preview.

- [x] Slice A — foundation: `src/viewer/` modules, tokens copied from the design system and pinned by a test, chrome that follows the system's light or dark setting, fonts served from the cache, one sidebar, tabs, menu and dialog used everywhere
- [x] Slice B — gallery: thumbnail cards with a score chip against the bar, search and type filter kept in the URL, a live status, and refresh on every edit
- [x] Slice C — detail shell: toolbar with state tabs, a More menu (JSON, copy ID, archive, delete), a delete dialog, and preview tools (zoom, fit, preview theme, safe area)
- [x] Slice D — inspector and comments: the Quality tab sorted lowest first with a reason line, Design system and Feedback restyled, the Import placeholder removed, the comment popover, and panels that refresh live
- [x] Slice E — archive, docs and acceptance: the archive tree with a preview panel, README and screenshots, and each screen beside its design
- [x] Follow-up — the viewer sent `Access-Control-Allow-Origin: *` on every response, so any page open in the same browser could read every canvas and its comments, and send a simple cross-origin POST or DELETE (archive, delete, add or resolve a comment) with no preflight. The header is gone from every route; a write is refused when its `Origin` is not the viewer's own or its `Sec-Fetch-Site` is not same-origin; and any request naming a host other than 127.0.0.1, localhost or [::1] is refused, which blocks DNS rebinding. Tested with raw requests and with a real page on another origin
- [x] Follow-up — the MCP server's read tools served the in-memory canvas after its file was edited outside the server: only mutating tools called `ensureFresh`, so `screenshot`, `read_nodes`, `export`, `snapshot_layout`, `get_variables`, `canvas_diff`, `canvas_list` and the rest returned the old design. Every tool now reads canvases through one helper that reloads a changed file first, and listings refresh every canvas the server holds; a guard test fails on a tool that reads around it, and an end-to-end test edits the file before each tool
- [x] Follow-up — a canvas file added on disk while the server runs (a git pull that brings a new canvas, possibly in a new project; another session writing to the global store) was not discovered until restart, because `ensureFresh` only reloads canvases the server already holds. Listings now re-read `workspace.json` and load canvas files nobody has loaded yet, a tool given an unknown id looks once before saying not found, a canvas moved to another project is found at its new place, and a path that now holds another canvas (a branch switch) drops the old id and loads the new one. JSON that is not a canvas is set aside until it changes, and a canvas this server deleted is never loaded back from a file it could not remove; a unit test covers those cases and an end-to-end test adds files to a bound repo and to the global store

_Full spec-driven breakdown in [`docs/specs/PHASE-33-SPEC.md`](docs/specs/PHASE-33-SPEC.md). Deliberately out of scope: a bundler or framework, a theme toggle, static thumbnails, a mirror marker, and the Import tab's content. The CORS policy on mutating routes was its own change, now done (above)._

### Phase 34 — Use your own AI account (v2.7)

The vision critique needs an API key, so people who already pay for an AI plan and have its command-line tool logged in never get it. This phase adds those tools beside the API keys, which keep working as they do now, and uses the same layer to finish Phase 14's image generation. Critique and images each get their own provider, whichever AI client is running framesmith: design in Claude Code, get critiqued by Codex, or the other way round. Nothing runs on a user's plan until they have agreed once.

- [x] Slice A — one provider layer: the judge, flow judge and reviser share a single call, so a new provider is one entry again; API-key requests byte-identical; cancelling a critique stops the model call; `canvas_revise` tries each pass on a copy, so an unjudged edit never reaches the canvas
- [x] Follow-up — `canvas_revise`, `canvas_evaluate` mode `llm` and `set_fonts` saved the copy they had read before a long wait, so a viewer comment or a git pull during it was overwritten and a canvas deleted during it came back. Every save after a wait now reads the canvas again first, and a guard test fails on a tool that does not
- [x] Slice B — critique through a CLI: Codex and Claude Code built in, any other through a custom command, run isolated and time-limited; nothing runs on a plan until the user has chosen it, and `ai_provider` shows and saves that choice
- [x] Slice C — image generation: `generate_image` fills an image slot to suit the design, compressed before it is saved; `ai_provider` lets the user choose who makes the images, and nothing is spent before that; agents read a short marker instead of picture data; an image's corner radius now clips the picture (closes the Phase 14 item)

_Full spec-driven breakdown in [`docs/specs/PHASE-34-SPEC.md`](docs/specs/PHASE-34-SPEC.md). Deliberately out of scope: MCP sampling (deprecated), a built-in Gemini provider, built-in CLIs on Windows, and image editing._

### Phase 35 — Direction before build

Given an open brief, framesmith produced the same cream, serif and terracotta landing page a model makes with no tools at all. Its own generator steers marketing pages to that look, and its gate scored it 99. On the same canvas, a page built around one concept chosen up front came out distinctive. This phase adds that step. On a marketing page the agent writes several concepts from the product's world, framesmith picks one by seed (or the user picks), the design system follows it, the generic look becomes a cliché tell, and the build is checked against its direction without needing a critique provider. Product screens are not gated.

- [x] Slice A — the direction record: `design_direction` rolls 5 to 7 distinct concepts and picks one by seed, stored per project in `directions.json`; page structures carry a marketing or product purpose
- [x] Slice B — the design system follows the direction: `generate_design_system` takes the direction's faces and colours, and no longer routes marketing pages to one fixed font pair
- [x] Slice C — the default look is a tell: `default-look` and `no-direction` block marketing pages; faces are classed from a table, never guessed
- [x] Slice D — review against the direction: `canvas_evaluate` returns a checklist from the direction, the agent answers it from a screenshot, and a marketing page is ready only when the answers pass for its current version
- [x] Slice E — agent surfaces across the phase, and an acceptance re-run on a new brief (a framesmith landing page): three unattended runs, three different worlds, each READY with a passed review and no default look

_Full spec-driven breakdown in [`docs/specs/PHASE-35-SPEC.md`](docs/specs/PHASE-35-SPEC.md). Deliberately out of scope: a built-in catalogue of concepts, a model call inside framesmith, default looks with no run that reproduces them, gating product screens, and the four bugs the experiment found (those ship as their own fix)._

### Phase 36 — Direction for every screen

The same experiment on four product screens (a desktop editor, a store's product page, a dashboard and a phone app) found a reproducible generic look for each one, and framesmith landed in it too. A direction broke away in 7 of 8 runs, but three honest "no" answers from the review were ignored, because only marketing pages are gated. This phase applies the direction step to every canvas, and lets a project the user wants conventional say so in the user's words.

- [x] Slice A — one gate for every canvas: `no-direction`, `default-look` and the review apply whatever the purpose; a conventional project, recorded with the user's words, satisfies them
- [x] Slice B — regions for app screens: the review's coverage check steps into a sidebar-and-main layout until it finds the panels, so an app screen is judged region by region
- [x] Slice C — agent surfaces across the phase, and an acceptance re-run of the four product briefs, framesmith only, with no instruction to roll a direction

_Full spec-driven breakdown in [`docs/specs/PHASE-36-SPEC.md`](docs/specs/PHASE-36-SPEC.md). Deliberately out of scope: new default looks for product screens (one brief each so far, and the desktop and dashboard ones are structural), a conventional project an agent picks by itself, and changes to the review's four questions._

### Phase 37 — Easy to find, easy to install, works the first time

framesmith is listed nowhere people look for MCP servers, installing it means editing a config file per client, and the first run downloads hundreds of megabytes of Chrome even when Chrome is installed. The README is 30,000 words, 77% of them reference, so a visitor has to dig for what framesmith is and how to install it. This phase is about adoption: one command that installs into every client and proves it works, listings where people look, a README that sells with the reference moved to `docs/`, and a first run timed from a clean machine.

- [x] Slice A — no Chrome download when a browser is installed: `puppeteer-core`, find an installed Chrome, Edge or Chromium first, download once into `~/.framesmith/browsers/` only when there is none
- [x] Slice B — `npx framesmith install` (and `uninstall`, `update`, `doctor`): finds the clients on the machine, configures the ones you pick without touching anything else, and finishes by rendering a canvas
- [x] Slice C — a README a visitor can read in a few screens, with one-click buttons; the reference, viewer, AI providers and per-client setup move to `docs/`
- [ ] Slice D — listed in the official MCP registry, and a Claude plugin from this repo for Anthropic's directory
- [x] Slice E — the first run timed from a clean home in every client on the test machine, under 5 minutes each
- [x] Slice F — a smaller install: the Lucide and Material Symbols icons ship as four data files instead of two packages of 29,000 files, so `npx -y framesmith`, which re-installs on every start, starts fast enough for every client

_Full spec-driven breakdown in [`docs/specs/PHASE-37-SPEC.md`](docs/specs/PHASE-37-SPEC.md). Deliberately out of scope: removing the Node requirement, an `.mcpb` bundle, a hosted remote server, and a docs site generator._

### Phase 38 — A marketing site

A real page for framesmith, designed in framesmith from a design direction, so what it does and how to install it live somewhere cleaner than the repository. It follows Phase 37, which gives it the install story and the docs to point at. Live at [framesmith.dev](https://framesmith.dev) since 2026-12-15, in its own repo, [framesmith-website](https://github.com/vicmaster/framesmith-website), with its canvases beside its code.

- [x] Slice A — the design: a direction rolled and chosen ("Chalk on steel"), then the home page, its two copy states, the 404 and the share image, approved before any code
- [x] Slice B — the skeleton: Astro and plain CSS, design tokens generated from the canvases, a preview for every pull request, and CI
- [x] Slice C — the pages, built from their canvases, with a drift check that compares the two
- [x] Slice D — click counting without cookies, metadata and weekly metrics
- [x] Slice E — launch: the repo made public, the domain connected, and this repo's links pointed at the site
- [x] Follow-up — the 18 problems found while designing the site: 17 are fixed in 2.10.0, and the site runs on it. The last one, a direction review that asks every page about the home page's first screen, waits for a second case

_Full spec-driven breakdown in the site's own [`SITE-SPEC.md`](https://github.com/vicmaster/framesmith-website/blob/master/docs/specs/SITE-SPEC.md). Deliberately out of scope: a docs site, because the docs stay Markdown in this repo, and a live demo in the browser. Whether the site brings people in is judged from 2027-02-09, eight weeks after launch, in its `docs/metrics.md`._

### Continuous integration (infrastructure)

Nothing runs on a pull request today: no workflow, no branch protection, no checks. That held because a single disciplined maintainer ran things by hand, but it has already failed silently — the repository has 102 test files and no `test` script to run them as a suite, and two tests were found failing at the v2.0.0 tag itself. The missing runner is the root cause; a pipeline that is red on its first run only teaches you to ignore the red X. Running the suite together for the first time turned up three failing tests, two of them red at the v2.0.0 tag itself; all three are fixed.

- [x] Slice A — a tiered runner (`test:fast` / `test:full`), the interactive viewer test excluded by name, `test-cli` moved to the Chrome tier, the stale `data-table` assertions rewritten against the scaffold as it exists now, the tabular-figures advisory regression investigated and settled in whichever direction the evidence supports, and the network/API-key tests confirmed to skip rather than fail when offline or keyless
- [x] Slice B — a GitHub Actions workflow on pull requests and pushes to master: a fast job (build as type check, plus the Chrome-free tier) and a separate Chrome job, no secrets required, with a pinned Node version and a matching `engines` field

_Full breakdown in [`docs/specs/CI-SPEC.md`](docs/specs/CI-SPEC.md). Deliberately out of scope: branch protection (the checks should earn trust before they can block a merge), a test framework (the plain-script convention works; rewriting 102 files is unrelated to what is broken), release automation, and coverage measurement._

### Issue-driven improvements (post-v1.8)

- [x] `replace_matching_properties` — bulk property edit: apply one `set` to every node matching a property/value predicate (AND across keys, token refs match literally, structured values by shape) with `scope`/`type` filters and a `dryRun` preview; ends the one-`U()`-per-node grind for wide changes (issue #127)
- [x] `canvas_set_facts` — record the figures the user supplied (a price, a plan limit from the brief) so `honest-content` stops flagging them; an invented figure beside a listed one still flags, and evaluate's `facts` field shows what the list cleared. Shipped with three fixes from the same 2026-12-10 landing-page experiment: renders wait for web fonts registered by URL, nodes nested through inline `children` get ids, and `\n` in text breaks the line
- [x] `canvas_set_genre` — stamp (or clear) `metadata.provenance.genre` directly (originally the `preset` field; Phase 30 split them), without `apply_preset`'s token/component churn, so an already-styled canvas can be calibrated for cliché-tell relaxation in one call; never moves `versionHash` (issue #162)

---

## Installation (target)

```bash
# npm
npx framesmith

# Claude Code
claude mcp add framesmith npx framesmith

# Cursor / other MCP clients
# Add to .mcp.json:
{
  "mcpServers": {
    "canvas": {
      "command": "npx",
      "args": ["framesmith"]
    }
  }
}
```

---

## Differentiators vs Pencil

| | Framesmith | Pencil |
|---|---|---|
| Open source | MIT | Proprietary |
| Works with any AI | Any MCP client | Claude Code only* |
| Self-hosted | Yes | No |
| Custom rendering | HTML/CSS (extensible) | Custom engine |
| File format | Open JSON | Encrypted .pen |
| Icons | 1,900+ Lucide icons | Built-in icon set |
| Components | Define & instance with overrides | Yes |
| Export | PNG, JPEG, WebP, PDF | PNG, PDF |
| Style presets | dark, light, material, minimal | Unknown |
| Vector paths | Limited (CSS shapes) | Full SVG paths |
| Interactive editor | Not in v1 (AI-only) | Yes |
| Price | Free | Paid |

*Pencil works via MCP so technically any client, but it's distributed as a proprietary binary.
