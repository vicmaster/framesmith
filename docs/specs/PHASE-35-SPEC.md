# Phase 35: Direction before build

> Spec-driven breakdown, borrowing spec-kit's flow: **Specify → Clarify → Plan → Tasks → Analyze**.
> This is a planning artifact, not code. File and symbol references verified against `src/` at commit 901fc90 on 2026-12-10.
> Sources:
> 1. A four-arm experiment on 2026-12-10. The same landing-page brief (a booking and firing-tracker app for pottery studios) went to the same model (Opus 5.5, high effort, unattended) four ways: no design tooling, a design skill that picks a direction before building, framesmith alone, and framesmith together with that skill.
> 2. The run logs of those four arms.
> 3. Throwaway repros against master the same day.

---

## 1. SPECIFY

### Problem

framesmith alone produced the least memorable of the four pages, at twice the cost of using no tool at all.

The run with no tool and the framesmith run landed on the same look: a cream page, a serif display face (Fraunces), and a terracotta accent. That is the look a model reaches for whenever the brief leaves the aesthetic open.

The skill's run, and framesmith together with that skill, each built the page around one concept taken from the product's world:
- "every section is a glaze", and
- "the side of a 50 lb box of clay".

Both concepts were chosen before anything was drawn.

The second result matters most. **On the same canvas, framesmith produced a distinctive page once a direction was fixed up front.** So the gap is the missing step, not the renderer. Its own score went *down* (99 → 95) as the page got better.

1. **framesmith has no direction step.**
   - The core loop (`INSTRUCTIONS`, `src/index.ts:62`) goes straight from a structure scaffold to polish.
   - There is nowhere to record what a page is about. There is no brief, intent or concept field on a canvas (`Canvas.metadata`, `src/types.ts:640`), a project (`src/types.ts:682`) or a workspace.
2. **framesmith steers marketing pages into the default look.**
   - `generate_design_system` has four personalities, each with a fixed font pair (`src/design-language.ts:77-128`).
   - Its parameter text routes "marketing/content → editorial" (`src/index.ts:1227`), and "editorial" is Fraunces + Source Sans 3 (`src/design-language.ts:95`).
   - The framesmith-only run did exactly that: `personality: "editorial"`, seed `#B4532A`.
3. **The gate cannot see the default look.**
   - None of the ten cliché tells (`ClicheTell`, `src/evaluate.ts:27-37`) looks at the page's overall palette or typeface.
   - framesmith has no way to tell a serif face from a sans, or a cream ground from any other light colour.
   - The default page scored 99 with zero warnings.
4. **Nothing checks the build against an intent.**
   - The vision critique sends only the screenshot (`judgeCanvas`, `src/llm-judge.ts:74`) and tells the model not to assume context.
   - It also needs the user to choose a provider, so an unattended run never gets it.
   - The skill's run had a fresh reviewer check the build against the concept it had committed to.

### Goals

- On a marketing page, the agent commits to one concept from the product's world before building. Its favourite look does not win by default.
- The design system follows that concept (faces and colours) instead of a fixed personality pairing.
- The evaluator flags the default look on marketing pages, unless the direction chose that look on purpose.
- The build is checked against its direction without a critique provider, so unattended runs get the check too.
- Product screens (dashboards, settings, forms) keep today's flow. For them, direction is advice, never a gate.

### User stories

- **US1:** I ask for a landing page and I'm not watching. The agent writes several concepts. framesmith picks one by seed, and the page is built around it. The result isn't the cream-and-serif page.
- **US2:** I'm watching. The agent shows me the concepts with the seeded pick marked. I pick another one, and that's what gets built.
- **US3:** The project has a landing page and a pricing page. Both inherit one direction, so they look like one product.
- **US4:** I really do want a warm, serif, paper look for my bookshop. I say so, the direction records that choice and why, and the evaluator does not flag it.
- **US5:** I'm designing a settings screen. Nothing new blocks me. If the project has no direction, I see one advisory line.
- **US6:** Before presenting a marketing page, the agent checks it against its direction from a screenshot (a fresh subagent where the client has them) and fixes what fails.

### Functional requirements

**Slice A: the direction record**

| # | Requirement | Check |
|---|---|---|
| FR-A1 | New tool `design_direction`. `{ projectId, candidates }` **rolls**: it takes 5 to 7 candidate directions, picks one by seed, and stores them all with the pick. A candidate is `{ name, world, thesis, refuses, palette: { strategy, ground, ink, accent }, type: { display, body }, signature, firstScreen }`. `world` is the object or material from the product's world the page is built around. `refuses` is the default look it rejects. `strategy` is `quiet` (neutral ground, one accent), `one-colour` (one strong colour carries large areas), `several` (three or four named colours) or `drenched` (the surface is the colour). `signature` is the one element that carries the idea. `firstScreen` says what the first viewport shows. | Unit: a valid roll is stored and the pick is returned. Each missing or empty field is refused, naming the field. |
| FR-A2 | **Distinct candidates.** A roll is refused, naming the clash, if two candidates share a `name`, share a `world` (case- and space-insensitive), or share both faces. It is also refused if more than one candidate falls in a default look (FR-C1) that its `refuses` does not name. That last check needs the face classes of FR-C4, so it ships with slice C. | Unit: one case per refusal. |
| FR-A3 | **Seed.** The pick is `seed mod candidates.length`, where the seed is 64 random bits written as 16 hex characters. An optional `seed` argument makes the pick reproducible. The record keeps `seed`, `chosen` (index), `chosenBy: "seed" | "user"` and `at`. `{ projectId, choose: n }` sets `chosen` with `chosenBy: "user"`. `{ projectId }` reads the record. `{ projectId, clear: true }` removes it. Rolling again replaces the record. | Unit: the same seed and candidates always give the same pick; choose, read and clear behave as stated. |
| FR-A4 | **Pinned look.** A candidate may set `pinned: { look, reason }`, where `look` names a default look (FR-C1) and `reason` quotes why the user wants it. A pinned candidate is allowed in that look, and FR-C2 does not fire for it. Only the user's words make a pin. The tool description says so. | Unit: a pinned warm-paper candidate rolls; the same candidate without the pin is counted under FR-A2. |
| FR-A5 | **Storage.** Directions live outside the files older framesmith versions rewrite, so an older version never drops one: `directions.json` keyed by project id, in `~/.framesmith/` (honours `FRAMESMITH_HOME`) for the global store and in `.framesmith/` for a bound repo. It is read on every use, so a pulled change applies at once. An unreadable file makes reads report the problem, and makes writes refuse instead of overwriting (the #222 rule). `canvas_bind` moves the bound projects' entries into the repo's file, re-keyed with the new project ids. Canvas discovery and the viewer's aggregation ignore the file. | Unit: global and repo round trip; bind re-keys; an unparseable file is not overwritten; discovery and aggregation skip it. |
| FR-A6 | **Purpose.** Each page structure carries `purpose: "marketing" | "product"`. `marquee-hero`, `bento-grid`, `stat-led`, `editorial-longform` and `pricing` are `marketing`; every other page structure is `product`. `apply_structure` stamps it into `metadata.provenance.purpose`. `canvas_set_type` gains an optional `purpose` that sets or clears it. A canvas with no purpose is treated as `product`. | Unit: every page structure has a purpose; stamp, override and default. |
| FR-A7 | **Provenance.** A canvas built while its project has a direction records the direction's seed in `provenance.direction` when a structure is stamped, and so does each build-log entry. `Provenance.seed` stays reserved for its original use. | Unit. |

**Slice B: the design system follows the direction**

| # | Requirement | Check |
|---|---|---|
| FR-B1 | `generate_design_system` gains an optional `fonts: { display, body, mono? }` that replaces the personality's pair. The faces load through the existing font pipeline. The personality still sets radii, density, motion and the type scale. | Unit: the override reaches the typography roles; e2e: the faces render. |
| FR-B2 | When the target project has a direction and the call passes no `fonts` or `seed`, the chosen candidate's faces and `palette.accent` are used, and the result says `fromDirection: true`. The direction's `ground` and `ink` are written to the light layer as `$bg-primary` and `$text-primary` (`src/color-system.ts:162-165`) when they pass AA against each other. Otherwise the result names the failing pair and keeps the generated ones. The dark layer is generated as today. | Unit. |
| FR-B3 | The routing text that sends marketing pages to `editorial` (`src/index.ts:1218`, `:1227`) is replaced. A personality describes how the page behaves (radii, density, motion), not what it is about, and a marketing page takes its faces from its direction. | Discoverability test: the phrase is gone from index.ts and GUIDELINES. |

**Slice C: the default look is a tell**

| # | Requirement | Check |
|---|---|---|
| FR-C1 | (Superseded in part by FR-C1a: the accent is no longer a feature.) **Looks are a data table** (`DEFAULT_LOOKS`), not hand-coded checks. It ships with one entry, `warm-paper`. A look matches when these hold (see FR-C1a): the page ground is a light warm tinted neutral (OKLCH L ≥ 0.92, C 0.005 to 0.05, hue 30 to 110; measured: framesmith run `#FDF5F2` = L 0.976, C 0.010, h 42; no-tool run `#F6F0E7` = L 0.957, C 0.014, h 78); the display role's face is a serif; and the accent is red-orange (hue 15 to 60, C ≥ 0.08; measured: `#BA5830` h 42, C 0.138 and `#A9471F` h 41, C 0.139). The ground is the root fill, else the first of `$bg-primary`, `$background` and `$surface` that is defined. A new entry needs a reproducible run that lands in it. | Unit: the experiment's two default pages (their token sets, as fixtures) match. The clay-box and glaze pages do not. |
| FR-C1a | **Amended 2026-12-11: warm-paper drops the accent.** Seven more landing pages made with no design tool (three for framesmith, three for a made-up Postgres migration CLI, plus the acceptance baseline) checked whether developer tools have a dark default look. They do not reliably: two of seven were dark, and in different ways. Five were cream (`#F3EFE6` to `#F5F2EC`) with a serif display (Newsreader, Fraunces, Iowan Old Style, `ui-serif`) and no terracotta at all, just an ink button and monospace labels. The cream ground and the serif face are the constant; the accent is not. warm-paper now matches on those two features. No page built from a direction in either experiment matches it. | Unit: the fixture holds all fourteen pages; the seven cream + serif ones match and the seven others (both dark pages and every directed page) do not. |
| FR-C2 | New cliché tell `default-look`. It fires on a `marketing` canvas that matches a look, unless the project's chosen direction pins that look. Being a cliché tell, it blocks presenting (`countBlocking`, `src/directive.ts:36`). Its message names the look and the features that matched (a warm ground and a serif display face for warm-paper). Its suggestion points to `design_direction`. On a `product` canvas it does not fire. | Unit + the discoverability tell list. |
| FR-C3 | New cliché tell `no-direction`. It fires on a `marketing` canvas whose project has no direction, so it blocks presenting. On a `product` canvas the same finding is a score-neutral `structure` info, so it advises without blocking. | Unit: both purposes. |
| FR-C4 | **Face classes come from a table, never a guess.** `src/font-class.ts` maps family names to `serif | sans | slab | mono | display`. It covers every face framesmith's generator ships, plus the Google families the table names. A family the table does not know classifies as `unknown`, and `default-look` never fires on `unknown`. | Unit: generator faces covered; an unknown family stays silent. |

**Slice D: review against the direction**

| # | Requirement | Check |
|---|---|---|
| FR-D1 | When the canvas's project has a direction, `canvas_evaluate` (every mode) returns `directionReview: { status, checklist, recordedAt? }`. The checklist has four questions built from the chosen candidate: **first screen** (does the first viewport show `firstScreen`?), **signature** (is `signature` present, and the strongest element?), **world** (would someone guess `world` without being told?), and **refused** (is `refuses` absent?). `status` is `missing`, `stale` (recorded for an older `versionHash`), `passed` or `failed`. | Unit: the checklist text comes from the record; each status. |
| FR-D2 | Two facts are checked by framesmith itself, not asked: the faces the canvas renders are the direction's faces or system fallbacks, and no default look matches unless it is pinned. Each failure is a `consistency` warning naming the face or the look. | Unit. |
| FR-D3 | `design_direction { canvasId, review: [{ id, pass, note }] }` records answers against the canvas's current `versionHash`. Every checklist id must be answered, and a `false` needs a `note`. It is stored in `metadata.directionReview`, which is outside the hash, so recording it changes nothing it checks. | Unit: incomplete answers are refused; recording does not change the hash. |
| FR-D4 | **Gate.** On a `marketing` canvas with a direction, the directive is ready only when the review is `passed` for the current hash. On a `product` canvas the review is advisory. The directive's text tells the agent to answer from a screenshot at the canvas width, and, where its client can start a subagent, to hand that subagent only the screenshot and the checklist. | Unit on `buildEvaluateDirective`. |
| FR-D5 | **Amended 2026-12-11: evidence-backed answers.** In the acceptance run, one page carried its idea mostly in the hero, yet its self-review passed every question. A passing `first-screen`, `signature` or `world` answer now cites `evidence`, the node ids that show it, and framesmith checks it against the rendered page once, when the review is recorded. Some first-screen evidence must start inside the first viewport, every signature node must render, and world evidence must sit in at least half of the page's sections (the root's direct children at least 120px tall). Failures are stored as `evidenceProblems` and fail the review. A node id that does not exist refuses the recording, and an edit made during the check makes the recording stop and ask again. `refused` stays evidence-free, since an absence is what the default-look check reads. Decided by Victor, 2026-12-11. | Unit: each check, including hero-only world evidence failing and a nav under 120px not counting as a section. e2e over MCP: evidence required, an unknown id refused, hero-only world evidence recorded as failed and reported by `canvas_evaluate`. |

**Slice E: agent surfaces and acceptance**

| # | Requirement | Check |
|---|---|---|
| FR-E1 | The core loop in `INSTRUCTIONS` becomes: for a marketing page, product questions only → `design_direction` roll (attended: show the candidates with the pick marked; unattended: build the pick) → `generate_design_system` from the direction → structure → build → evaluate until clean, including the direction review. The `init` GOTCHAS, the `design_direction` and `generate_design_system` docstrings, and `docs/GUIDELINES.md` say the same thing. The README gains the tool row. | `test-discoverability.ts`: the new tool, both tells, the `purpose` values and the `directionReview` fields. |
| FR-E2 | **Acceptance re-run.** A new brief, a landing page for framesmith itself, so the run cannot lean on the 2026-12-10 brief, whose answers the docs now quote as examples (the clay box, the glaze shelf). It is also a different kind of product: a developer tool, whose generic look is not warm-paper. framesmith only (built from this branch), three unattended runs, plus one run with no design tooling on the same brief to show what the default looks like. Each framesmith run must: record a direction with a seed; end with no `default-look` or `no-direction` tell; record a passing review for the final hash; and not match `warm-paper`. The three must have three different `world`s. The report goes in `docs/launch/` (local) and the PR. | Manual, run before the slice E PR. |

### Non-goals (explicit scope cuts)

- **No built-in catalogue of worlds or concepts.** The agent writes the candidates and framesmith validates and picks. A curated catalogue is a large content effort with no evidence yet that it beats agent-written candidates under the FR-A2 rules.
- **No model call inside framesmith for the direction.** The calling agent is the model.
- **No more default looks without evidence.** `DEFAULT_LOOKS` ships with the one look the experiment reproduced. Others (a dark page with one neon accent, editorial hairlines with an italic serif) wait for a run that lands in them.
- **No gate on product screens.** That's Victor's decision. Quiet and conventional is often right there.
- **No change to the provider-based critique.** The direction review needs no provider. Adding the brief to `judgeCanvas`'s prompt is left for later.
- **The four bugs the experiment surfaced ship as their own fix, not in this phase:**
  - A font registered by stylesheet URL renders in the fallback face, because screenshots are taken before web fonts load.
  - Nodes nested through inline `children` get no ids.
  - `\n` in text content is ignored.
  - `honest-content` flags prices the user supplied.

---

## 2. CLARIFY (forks: decisions)

| Fork | Decided | By |
|---|---|---|
| Who picks the concept | The agent writes 5 to 7 and framesmith picks by seed. An attended run shows them and the user may choose another or re-roll. | Victor, 2026-12-10. Evidence: the skill's run, which used a seed, avoided the default; both runs without one landed in it. |
| Where the direction lives | Project level, inherited by every canvas in it. | Victor, 2026-12-10. Precedent: design tokens inherit workspace → project → canvas. |
| Gate strength | Blocking on marketing pages, advisory on product screens. | Victor, 2026-12-10. |
| Review without a provider | In this phase, as a checklist the agent answers and framesmith records against the hash. | Victor, 2026-12-10. |
| How a canvas becomes "marketing" | From the stamped structure's `purpose`, overridable with `canvas_set_type`. Nothing in the code marked marketing pages before (the closest proxy, `axes.heroTreatment`, puts `split-workbench`, an app shell, among heroes). | Evidence: `src/structures.ts:513-516`. |
| Storage file | A separate `directions.json`. An older framesmith rewrites `workspace.json` project entries from its own fields (`RepoProjectEntry`, `src/repo-store.ts:31`), so a field added there would be dropped. A schema bump would not prevent that either: a newer file is still written "best-effort" (`migrateWorkspaceFile`, `:199`). | Evidence: code. |
| Missing direction on a marketing page | A cliché tell (blocking). On product screens, a `structure` info. A cliché finding blocks at any severity (`countBlocking`), so the product-screen advisory cannot be a cliché tell. | Evidence: `src/directive.ts:36-40`. |
| Serif detection | A curated table; unknown families stay silent. | Precedent: `snapToTokens` never guesses, it reports ties instead (Phase 17). |
| Candidate count | 5 to 7. The winning run wrote 7. Fewer than 5 leaves the seed little to choose from; more than 7 costs tokens without new evidence. | Evidence: run log. |

---

## 3. PLAN (technical: mapped to real symbols)

- **`src/direction.ts` (new):**
  - the `Direction` and `Candidate` types;
  - the `validateCandidates`, `pick` and `matchDefaultLook` helpers;
  - the `DEFAULT_LOOKS` table;
  - read/write of `directions.json` through the repo-store backend (global or repo).
- **`src/font-class.ts` (new):** the family → class table.
- **`src/types.ts`:**
  - `Structure.purpose` (`:508`);
  - `Provenance.purpose` and `Provenance.direction` (`:536`);
  - `EvaluationResult.directionReview`;
  - two new names in `ClicheTell` (`src/evaluate.ts:27`).
- **`src/structures.ts` and `src/structures-desktop.ts`:** `purpose` on every page structure.
- **`src/evaluate.ts`:**
  - `tellDefaultLook` and `tellNoDirection` registered in `checkCliche` (`:2034`), reading `ctx.tokens` (merged through `getCanvasTokens`);
  - the FR-D2 checks under `consistency`;
  - `directionReview` built next to the genre report (`:2984`).
- **`src/directive.ts`:** `buildEvaluateDirective` (`:56`) adds the FR-D4 condition.
- **`src/design-language.ts` and `src/index.ts`:**
  - the `fonts` override;
  - `fromDirection`;
  - the routing text replaced.
- **`src/bind.ts`:** re-key `directions.json` with the project `idMap`.
- **`src/aggregate.ts` and `src/repo-store.ts`:** skip `directions.json` in discovery and aggregation.
- **`src/index.ts`:**
  - the `design_direction` tool;
  - `purpose` on `canvas_set_type` (`:2148`);
  - `INSTRUCTIONS` (`:50-98`), `WORKFLOW_CHEATSHEET`, `GOTCHAS` (`:129-159`).

---

## 4. TASKS

| Slice | PR | Contents |
|---|---|---|
| A | 1 | `direction.ts`, storage + bind re-key + discovery skip, `design_direction` (roll / choose / read / clear), `purpose`, provenance, docs for the tool |
| B | 2 | `fonts` override, direction-fed generation, routing text replaced |
| C | 3 | `font-class.ts`, `DEFAULT_LOOKS`, `default-look`, `no-direction`, the FR-A2 default-look refusal, fixtures from the experiment |
| D | 4 | `directionReview`, framesmith-checked facts, review recording, directive gate |
| E | 5 | INSTRUCTIONS / GOTCHAS / GUIDELINES pass across the phase, acceptance re-run, VISION ticks |

Each slice keeps `npm test` and `typecheck:tests` green and re-touches the shared agent surfaces (the #77 rule).

---

## 5. ANALYZE (risks and checks)

- **Agents write lazy candidates to get past the roll.**
  - FR-A2 refuses near-duplicates and more than one unacknowledged default look.
  - The review then checks the build against whichever candidate won, so a weak candidate costs the agent later.
- **The seeded pick is weak.**
  - When attended, the user chooses another.
  - When unattended, it's built anyway, as the winning experiment run was (candidate 5 of 7).
  - E2 measures this across three runs.
- **The self-review is answered dishonestly.**
  - It's a check the agent must walk from a screenshot, not a proof.
  - The two facts framesmith can measure (faces, default look) are checked by code (FR-D2), and FR-D4 asks for a fresh subagent where one exists.
- **Cost.** Writing 5 to 7 candidates adds tokens before any drawing. The skill's run cost $7.88 against $5.41 for framesmith alone. E2 reports cost per run, so the trade is visible.
- **False positives on warm-paper.**
  - Only marketing canvases are checked.
  - The look needs both features, the warm ground and the serif display face.
  - A pin exempts it.
  - The fixtures pin both directions: the default pages match, the distinctive ones do not.
- **Old versions and storage.** `directions.json` is a file old versions never write. A repo bound by a new version and then used with an old one keeps its directions untouched; the old version just doesn't read them.
