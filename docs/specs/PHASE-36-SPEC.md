# Phase 36: Direction for every screen

> Spec-driven breakdown, borrowing spec-kit's flow: **Specify → Clarify → Plan → Tasks → Analyze**.
> This is a planning artifact, not code. File and symbol references verified against `src/` at commit 698eef3 (v2.8.0 plus #296) on 2026-12-12.
> Sources:
> 1. A product-screen experiment run on 2026-12-12 (`~/Projects/experiments/product-screens-2026-12-12/REPORT.md`, local). It used four briefs: a desktop podcast editor, a coffee roaster's product page, a food bank's operations dashboard, and a grocery-list phone app. Each ran five times unattended on Opus 5.5 at high effort: twice with no design tool, once with framesmith v2.8.0, and twice with framesmith plus a design direction.
> 2. The Phase 35 spec and its acceptance runs.

---

## 1. SPECIFY

### Problem

Phase 35 made a marketing page start from a design direction, and only a marketing page. The 2026-12-12 experiment shows the generic look is not a landing-page problem.

1. **Every kind of product screen has its own reproducible default, and framesmith lands in it.** In all four briefs, both no-tool runs and the framesmith run produced the same look:
   - **Desktop app:** a light, neutral editor with pastel waveform tracks.
   - **Product page:** warm-paper. It is the same cream, serif and terracotta page Phase 35 flags on marketing pages, but it is not flagged here, because `default-look` only runs on marketing canvases (`directionFindings`, `src/evaluate.ts:2149`).
   - **Dashboard:** a white admin panel with a sidebar, KPI cards and coloured bars.
   - **Phone app:** pale mint, dark green and rounded cards. The three runs were almost identical.
2. **A direction moves product screens too.** Seven of the eight direction runs are clearly distinct from their brief's default: a dark editor with amber VU meters, a coffee shop menu board, a roast log, a hi-vis volunteer dashboard, a grocery list as a thermal receipt, and one as yellow shelf tags.
3. **An honest "no" is ignored.** Three direction reviews answered "no", and the screenshots agreed. The agents stopped anyway, because the review only gates marketing canvases (`gates`, `src/evaluate.ts:2104`; `reviewOpen`, `src/directive.ts:65`).
4. **The review's coverage rule cannot judge an app screen.** World evidence must sit in at least half of the page's sections, and a section is a direct child of the root at least 120 px tall (`SECTION_MIN_HEIGHT`, `src/direction.ts:268`; counted in `design_direction`, `src/index.ts:623`). The direction runs' app screens had one or two root children (a sidebar and a main pane), so the rule asked for one, and one region was always enough.

### Goals

- Every canvas starts from its project's direction, whatever the screen: page, app, store, dashboard or phone.
- A canvas is ready only once its review against the direction has passed, so an honest "no" holds it back.
- The review's coverage rule counts the regions of an app screen, not only the sections of a scrolling page.
- The default-look check runs on every canvas.
- A project you want conventional can say so in your words, and the gates then check that honestly instead of disappearing.

### User stories

- **US1:** I ask for a dashboard and I'm not watching. The agent rolls a direction for the project, builds in it, reviews it, and fixes what the review says before calling it ready.
- **US2:** My internal admin tool should look standard. I say so, the direction records it with my words, and the screens are judged as clean conventional UI without a concept.
- **US3:** A store's product page lands in cream and serif. It is flagged like a landing page would be.
- **US4:** A desktop editor's idea shows only in its toolbar. The review fails with "the idea is in 1 of 5 regions", just as a landing page's would with sections.

### Functional requirements

**Slice A: one gate for every canvas**

| # | Requirement | Check |
|---|---|---|
| FR-A1 | `no-direction` fires on every canvas whose project has no direction, whatever its `purpose`. The score-neutral product advisory from Phase 35 FR-C3 is removed. | Unit: marketing, product and unstamped canvases. |
| FR-A2 | `default-look` fires on every canvas that matches a default look, unless the chosen candidate pins that look or the project is conventional (FR-A4). Phase 35 FR-D2's product-only default-look `consistency` info is removed, since the tell now covers it. | Unit: the experiment's product-page fixtures match. |
| FR-A3 | **The review gates every canvas.** `directionReview.gates` is true for every canvas in a project with a rolled direction, and the directive is READY only once the review has passed for the current version. Phase 35 FR-D2's face check becomes a warning on every canvas. The "Optional on a product screen" directive text is removed. | Unit on `buildEvaluateDirective`. |
| FR-A4 | **Conventional, only on the user's word.** `design_direction({ projectId, conventional: { reason } })` records that the user wants a conventional look. `reason` quotes them, and the tool description says only the user's own words make it. In a conventional project: `no-direction` and `default-look` do not fire, no review is asked for, and `directionReview` reports `{ status: "conventional", reason }`. Rolling candidates replaces it, and `clear` removes it. The project's other gates (craft, cliché, usability, coverage, stress) are unchanged. | Unit + e2e over MCP. |
| FR-A5 | `purpose` stays: it is still stamped and listed, and it still names the page kind. It no longer changes any gate. | Unit: gating ignores purpose. |

**Slice B: regions for app screens**

| # | Requirement | Check |
|---|---|---|
| FR-B1 | **Regions replace sections** in the world check.<br>1. Start with the root's direct children that render at least 120 px tall and 120 px wide.<br>2. While there are fewer than 3, replace the largest with its own children that clear the same floor (at most 3 steps down, never with nothing). With one or two regions the largest always holds at least half of their area, so slice B dropped the area test the first draft had: it could never fail.<br>3. World evidence must sit in at least half of the final regions.<br>4. Evidence counts for the region it sits in. A node that wraps regions counts for all of them only when it paints a surface of its own (a fill different from what it sits on, a stroke, a shadow or a picture), so citing an app shell proves nothing; the canvas root counts for none.<br>A scrolling page with 3 or more sections keeps exactly today's count. An app shell's sidebar and main pane become the sidebar plus the main pane's panels. | Unit: the desktop, dashboard and phone canvases from the experiment as fixtures, and an unchanged count on the Phase 35 landing pages. |
| FR-B2 | The evidence messages say "regions" and name them by node name, as sections are named now. | Unit. |

**Slice C: agent surfaces and acceptance**

| # | Requirement | Check |
|---|---|---|
| FR-C1 | The marketing-only path in `INSTRUCTIONS` becomes the path for every new project: product questions, `design_direction`, `generate_design_system` from the direction, the core loop, and a review before READY, with the conventional option for the user's word. GOTCHAS, the cheatsheet, the `design_direction`, `generate_design_system` and `canvas_evaluate` docstrings, README and GUIDELINES say the same thing. | `test-discoverability.ts`: the conventional status and the regions wording. |
| FR-C2 | **Acceptance re-run.** The four 2026-12-12 product briefs, framesmith only (built from this branch), with no instruction to roll a direction. Each run must end with: a direction it rolled itself, picked by seed; READY in detailed mode; a review passed with evidence; and no `default-look` or `no-direction` tell. The report goes in `docs/launch/` (local) and the PR. | Manual, before the slice C PR. |
| FR-C3 | **State variants inherit their base screen's review.** Found in the first acceptance run: an empty state could not pass its own review, because the direction's first screen and signature live on the screen with data. A variant (`metadata.variant.of`) reports its base's review, judged against the base's current version, with `inheritedFrom: { canvasId, name }`; a review recorded on a variant whose base exists in the project is refused. A variant whose base is gone stands alone. The tells and the face check still run on the variant itself. | Unit and e2e: inheritance, staleness from the base's version, the refusal, an orphaned variant. |

### Non-goals (explicit scope cuts)

- **No new default looks for product screens yet.**
  - The phone default (pale mint plus dark green plus rounded cards) came from one brief, a grocery app, where green may be the brief speaking.
  - The desktop and dashboard defaults live in layout and component choice, which the token-based `DEFAULT_LOOKS` cannot see.
  - Each waits for a second brief that reproduces it, or for a structural detector.
- **No conventional project without the user's words.** An unattended agent cannot choose it; it rolls.
- **No change to the review's four questions.** Only what counts as a region changes.

---

## 2. CLARIFY (forks: decisions)

| Fork | Decided | By |
|---|---|---|
| Gate strength on product screens | The same as marketing: a direction is required and the review gates readiness. | Victor, 2026-12-12. Evidence: a direction moved product screens in 7 of 8 runs, and the 3 honest "no"s were ignored. |
| The default look on product screens | It runs everywhere. | Victor, 2026-12-12. Evidence: both no-tool product pages were warm-paper. |
| An honest way out for standard UI | A conventional project, on the user's words only, recorded with the quote, like a pinned look. It satisfies the direction and default-look gates and asks for no review. | Victor's recommended option, 2026-12-12. Precedent: `pinned` (Phase 35 FR-A4). |
| What `purpose` does now | It is kept as a label and no longer gates anything. Removing it would break stamped canvases and the build log for no gain. | Evidence: code (`Provenance.purpose`, `Structure.purpose`). |
| The coverage unit for app screens | Regions found by stepping into a dominant child until there are at least 3. Landing pages with 3 or more sections are unchanged. | Evidence: the experiment's app screens had 1 or 2 root children. |
| Thresholds for regions | 120 px in both directions, the largest at half the combined area, at most 3 steps. 120 px is today's section floor; requiring it in both directions keeps a thin toolbar or rail from counting. | Code precedent (`SECTION_MIN_HEIGHT`), checked against the experiment's canvases in slice B. |

---

## 3. PLAN (technical: mapped to real symbols)

- **`src/evaluate.ts`:**
  - `directionFindings` (`:2149`) drops the `marketing` branch for `no-direction` and `default-look`, and reads the conventional record.
  - `directionReviewFor` (`:2100`) sets `gates` from "the project has a rolled direction", reports `status: "conventional"`, and drops the product-only default-look info.
- **`src/directive.ts`:** `reviewOpen` (`:65`) is unchanged in shape, but now covers every canvas; the advisory text goes.
- **`src/direction.ts`:**
  - `Direction` gains an optional `conventional: { reason }` record, whose candidates and seed are absent;
  - `reviewStatus` returns `"conventional"`;
  - a new `findRegions(root, rects)` replaces the section list, and `checkEvidence` takes regions.
- **`src/index.ts`:**
  - `design_direction` takes `conventional`;
  - its review handler (`:623`) builds regions instead of sections;
  - INSTRUCTIONS, GOTCHAS and the cheatsheet change.
- **Tests:** about 14 test files check readiness or cliché counts, and with every canvas gated they need a direction. A `test/direction-fixture.ts` helper (a direction plus a passed review) keeps that to one line each. The pattern gate already gives its projects a direction.

---

## 4. TASKS

| Slice | PR | Contents |
|---|---|---|
| A | 1 | One gate for every canvas, the conventional record, the removed advisory paths, the test helper and the test fallout, docs for the gate |
| B | 2 | `findRegions`, regions in the evidence check and its messages, fixtures from the experiment |
| C | 3 | INSTRUCTIONS, GOTCHAS, cheatsheet, docstrings, README and GUIDELINES across the phase; the acceptance re-run; VISION ticks |

---

## 5. ANALYZE (risks and checks)

- **Every existing canvas reads NOT READY after the upgrade** until its project rolls a direction and its screens pass a review, or the user declares the project conventional. That includes quick sketches in the default "Personal > Untitled" project.
  - The release notes must say so plainly, with the two ways forward.
  - This is a bigger behaviour change than Phase 35's, which is worth weighing when the release is called.
- **Cost per screen rises.** In the experiment, a direction run cost $10.93 on average against $7.04 without one. The roll happens once per project; the review happens per screen and renders once.
- **The conventional option becomes an escape hatch.** It needs the user's quoted words, it is visible in `directionReview`, and an unattended agent cannot use it. Each step mirrors the pin, which has held up.
- **The region rule misjudges an unusual layout,** such as a single huge canvas or a grid of many small tiles.
  - The step-down stops after 3 levels.
  - A page with no qualifying region fails with a message saying so, as sections do now.
  - Slice B checks the rule against all twelve framesmith canvases from the experiment.
- **Test fallout hides a real regression.** The helper gives a direction and a passed review explicitly. A test that checks the gate itself does not use it.
