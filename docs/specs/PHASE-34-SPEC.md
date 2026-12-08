# Phase 34: Use your own AI account

> Spec-driven breakdown, borrowing spec-kit's flow: **Specify → Clarify → Plan → Tasks → Analyze**.
> This is a planning artifact, not code. File and symbol references verified against `src/` at commit 1a1a8e6 on 2026-12-06.
> Sources: (1) the current judge, flow judge and reviser code; (2) throwaway runs on 2026-12-06 that sent framesmith's real prompts and committed screenshots through `codex` 0.160.1 and `claude` 2.1.337, with no API key set; (3) the vendors' public docs, read the same day.

---

## 1. SPECIFY

### Problem

The vision critique (`canvas_evaluate` mode `"llm"`, `project_evaluate` mode `"llm"`, `canvas_revise`) needs `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`. Many people who use framesmith already pay for an AI plan and have its command-line tool installed and logged in, but no API key. For them the critique never runs.

1. **No way to use an account the user already has.** `pickProvider` (`llm-judge.ts:77`) knows two SDKs and nothing else.
2. **Adding a provider costs three adapters, not one.** Phase 13 promised "a one-table-entry change". There are now three tables (`judges` and `flowJudges` in `llm-judge.ts`, `revisers` in `reviser.ts`), so two providers are six near-identical functions.
3. **Image generation was never built.** It has been open in Phase 14 since the start. Scaffolds ship empty media slots (`structures.ts:222`, `structures.ts:1666`), so a finished catalogue or detail screen still shows grey boxes.

### Goals

- **Any provider, for each job.** Critique and images are chosen separately, and neither depends on which AI client is running framesmith. Someone designing in Claude Code can be critiqued by Codex, and someone designing in Codex can be critiqued by Claude Code.
- **A provider is offered only for what it can do.** One that cannot make images is never offered for images.
- Someone with no API key can run every critique feature through a CLI they are already logged in to.
- API-key users see no change: same selection, same models, same results.
- Any other CLI can be plugged in without a framesmith release.
- An agent can fill an image slot with a generated picture that suits the design and does not bloat the repo.
- Nothing is sent through a user's plan until that user has agreed once.

### User stories

- **US1**: I have Codex and no API key. The first critique tells my agent Codex is available. I say yes, and every later critique uses it.
- **US2**: I have an API key set. Critique works exactly as before.
- **US3**: I use a CLI framesmith does not know. I point framesmith at a small script and critique works.
- **US4**: My agent builds a catalogue screen and fills its six media slots with pictures that look like one set.
- **US5**: I design in Claude Code. Codex critiques my screens and makes my images, because Claude Code has no image generator.
- **US6**: I design in Codex. Claude Code critiques my screens, and Codex or my OpenAI key makes the images.
- **US7**: I have neither a key nor a CLI. The heuristic result still returns, with a note, as today.

### Functional requirements

**Slice A: one provider layer**

| # | Requirement | Check |
|---|---|---|
| FR-A1 | `src/providers.ts` holds one `providers` table. A text provider is one function: `complete({ system, user, images: [{ name?, png }], maxTokens, json, signal }) → { text, model }`, where `json` says the answer must be a JSON object. `judgeCanvas`, `judgeFlow` and `reviseCanvas` build the prompt, call it, and parse the text. `judges`, `flowJudges` and `revisers` are deleted. An entry can do a job when it has that job's function: `complete` for critique, and from slice C `generate` for images. No code outside the table tests for a provider by name: key variables, the order they are tried in, the tool's `provider` values and the "not configured" message all come from the table. | Unit: a stub in the one table drives all three features. |
| FR-A2 | The `anthropic` and `openai` providers send what they send today: same endpoint, prompts, models, token limits, and order of text and images. Unnamed images go before the prompt for `anthropic` and after it for `openai`; named ones (a flow, even when a name is empty) each follow a `Screen: <name>` line, with the prompt last, for both. `openai` keeps `response_format: json_object` for judging and omits it for revising. Selection is unchanged: a known `FRAMESMITH_LLM_PROVIDER`, else the first non-empty key, Anthropic first. | Unit: request bodies captured on master (1a1a8e6 code) and after the change are byte-equal for judge, flow and revise on both SDKs, with default and overridden models, an empty screen name, and with and without suggestions. |
| FR-A3 | A cancelled tool call cancels the provider call. The three handlers pass the MCP request's `signal` down, and no new render or provider call starts after it. Nothing is stamped or written after a cancel. `canvas_revise` tries each pass on a copy and changes the canvas only when the pass is accepted, by running its ops on the canvas as it is then. So a cancel, a failed render or judge call, or a rejected pass leaves nothing to undo, an edit another tool makes meanwhile is kept (an accepted pass wins where both set the same property), and unjudged ops never reach the file. A change another process makes to the canvas file during the loop is kept the same way: the canvas is read again after every model answer, and one deleted or unreadable by then ends the call with an error. If that edit removed a node the ops need, the pass stops with `apply-error`. | Unit: a failure in each step, with and without an edit made during it, leaves only that edit; two loops on one canvas do not affect each other. e2e: cancelling over MCP closes the connection for both SDKs, renders nothing more, and leaves the canvas files unchanged; a comment, a pull or a delete during each wait is respected, in the global store and a bound repo. |

**Slice B: critique through a CLI**

| # | Requirement | Check |
|---|---|---|
| FR-B1 | Two built-in CLI providers, equal to each other and to the SDKs. `codex`: `codex exec`, prompt on stdin, screenshots as `-i` files, answer read from `-o`. `claude-code`: `claude -p`, prompt and screenshots as one stream-json message on stdin, answer read from the `result` event. | Unit with a fake of each on `PATH`; manual test with the real ones. |
| FR-B2 | Custom provider `command`: `FRAMESMITH_LLM_COMMAND` is an executable, or a JSON array of the executable and its arguments. The executable is an absolute path or a bare name on `PATH`; any other relative path is refused, because the command runs in a temp folder. It gets `{ system, user, images: [{ name, path }] }` as JSON on stdin (`path` absolute, `name` null unless it is a flow screen) and prints the answer. An empty value is unset; one that starts with `[` must parse as a non-empty array of strings; anything else is one executable, spaces included. It runs without a shell, and keeps the API keys. The verdict records the executable's file name as the model. | Unit: a fixture script passes judge, flow and revise; one case per form and per refusal. |
| FR-B3 | **Isolation.** Each CLI run gets a new temp folder as its working directory, holding only the screenshots, removed afterwards, whatever the outcome. A program is looked up only in absolute `PATH` folders that are not a `node_modules/.bin`, or a link to one: `npx` puts the current repo's one first, and a cloned repo must not decide which `codex` runs. A built-in CLI gets that same filtered `PATH`. `codex` runs with `--ephemeral --ignore-user-config --skip-git-repo-check -s read-only`, with shell, apps, plugins, browser, computer use, sub-agents and web search turned off, and image generation on only for image jobs. `claude` runs with `--safe-mode --strict-mcp-config --tools "" --no-session-persistence`, and not `--bare`, which ignores the user's login. Neither loads the user's MCP servers, so a CLI cannot call framesmith again. | Unit: exact arguments. Manual: asked to read a text file outside its folder and to create a file inside it, Codex can do neither. |
| FR-B4 | **Own account.** Every key variable in the provider table (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) is removed from a built-in CLI's environment, so choosing a CLI never bills the keys framesmith uses. The rest of the CLI's own setup is left alone. framesmith never reads a CLI's credential files. | Unit: the fake CLIs report which of the two names they can see. |
| FR-B5 | **Limits.** A CLI run is stopped, with its whole process group, after 120 s (`FRAMESMITH_CLI_TIMEOUT_MS` overrides; a value that is not a positive number is ignored), when the tool call is cancelled, when it prints more than 10 MB in all, or when framesmith exits or gets SIGINT or SIGTERM. Two limits: if framesmith itself is killed outright, the CLI finishes its one answer and stops; a child that moves to a session of its own is out of reach, though it cannot hold the answer back. A child it leaves behind after answering is stopped too. | Unit: a fake CLI that spawns a child and hangs leaves neither running, for each case. |
| FR-B6 | **Ask once.** With no key, no env choice and no saved choice, every installed CLI is listed, and none is run. `llmNote` / `flowNote` / the `canvas_revise` message names them, says they use the user's plan quota and receive the screenshot, suggests one other than the AI that made the design for a more independent opinion, and tells the agent to ask the user before calling `ai_provider`, with `"none"` if they decline, so a no is asked once too. Nothing is rendered first. With none installed, the message says what can be set up. | Unit: with both fakes installed, both are named and neither records a run; after `"none"` the message offers nothing. With a key set, no message. |
| FR-B7 | New tool `ai_provider`. With no arguments it returns, for `critique`, the active provider, why it is active, every other provider available, and any problem. `{ critique: name }` saves a choice, `{ critique: "none" }` turns the critique off, and `{ critique: null }` clears the choice; the result says when an env variable still decides. A provider that is not available here is refused, naming those that are. Saved in `~/.framesmith/providers.json` (honours `FRAMESMITH_HOME`), never in a repo's `.framesmith/`, read again on every use, keeping keys it does not know. A file that cannot be parsed is replaced by the next save. It cannot set a command. | Unit + e2e over MCP. |
| FR-B8 | Order: the call's `provider` → env (`FRAMESMITH_LLM_PROVIDER` when it names a provider, else `command` when `FRAMESMITH_LLM_COMMAND` is set) → saved choice → API key as today → none. The client running framesmith plays no part. A call's `provider` may name `codex`, `claude-code` or `command` only if the user chose that one through env or `ai_provider`; otherwise it is told which provider is in use and how to switch, or gets the FR-B6 message when none is. No file, or no `critique` in it, is no choice. A choice that cannot run (not installed, a broken command, a saved name this version does not know, an unreadable file) never falls through to the next step: the critique is unavailable, the heuristic result still returns, and the note says what is wrong and how to fix it. An `FRAMESMITH_LLM_PROVIDER` that names no provider is ignored as today, and the result now says so. The provider is settled once per tool call, before rendering, so a loop never mixes judges. Before each model call a CLI must still be chosen, or the tool call stops there. `canvas_evaluate` and `project_evaluate` gain the `provider` parameter `canvas_revise` has. | Unit: every combination of call, env, command, saved (including unreadable, unknown and `none`), key and installed CLIs against a table of expected results; a choice cleared or changed during a loop, with a key set. |
| FR-B9 | Flow screens keep their names. Providers that take images as files (`codex`, `command`) get a numbered list of bare names in the prompt, in file order; `claude-code` gets each name right before its image, as the SDKs do. | Unit: names in the prompt equal the names given to `parseFlowRubric`. |
| FR-B10 | A CLI that is missing, logged out, over quota, or returns no usable answer gives an error with the CLI's name and its own reason, up to 300 characters: the last line of its error output, or for `claude-code`, which reports failures in its `result` event, that text. An answer that does not parse names the provider too. No silent switch to another provider. | Unit: one case each, with the fakes answering as the real CLIs did when logged out. |

**Slice C: image generation**

| # | Requirement | Check |
|---|---|---|
| FR-C0 | **Who makes the images** is a second choice beside the critique, with the same rules (FR-B6, FR-B8) and its own settings: the call's `provider` → `FRAMESMITH_IMAGE_PROVIDER`, else `FRAMESMITH_IMAGE_COMMAND` when set → the saved `images` choice → none. An `OPENAI_API_KEY` makes `openai` available but is not a choice: a key set for other work must not start paying for pictures. A call may name any provider only if the user chose it for images. Neither job's setting or choice affects the other. Only providers that can make images count, so an Anthropic key is never used and `claude-code` is never offered. A `FRAMESMITH_IMAGE_PROVIDER` that names none of them is reported and nothing is made, unless the call names a provider the user chose: unlike the older critique setting there is nobody relying on it being ignored. With nothing chosen, the message names the ones available, says they spend plan quota or API credit and get the prompt, not the design, and tells the agent to ask the user. `ai_provider` gains `images` and reports both; one call can save both, and if either is refused nothing is saved. | Unit: every combination for each job, and critique on `claude-code` with images on `codex`; e2e: `images: "claude-code"` refused, naming those that can. |
| FR-C1 | New tool `generate_image({ canvasId, nodeId, prompt, style?, replace?, provider? })`. One image per call. The target and the provider are checked before anything is rendered or sent. A cancelled call stops the provider and writes nothing. | e2e over MCP with a fake provider. |
| FR-C2 | The target is an `image` node, with a picture or without; a frame holding only an image, which means that image; or a frame that is empty or holds only an icon, where one `image` child replaces the icon and fills the frame (`width` and `height` 100%, `objectFit: cover`, the frame's corner radius) and the frame clips it, so nothing around it moves (a frame with an `overflow` of its own keeps it). Anything else is refused, saying what is there: a frame with other content, another node type, a component instance or a node inside one, the canvas root, or a slot under 16 px in either direction once laid out (measured on the image itself, so padding counts and a frame with no height is caught). A picture framesmith did not make, or that changed since, is replaced only with `replace: true`; one it made is replaced freely, so trying again is the same call. An image's corner radius now clips the picture; until now it was ignored unless the node also had `overflow: "hidden"`. | Unit per case, including the scaffold slots `cat-1-media` and `dtm-media`; browser: a rounded corner shows what is behind it. |
| FR-C3 | Providers that can make images: `codex` (its built-in generator, isolated and limited as in FR-B3 to B5, with image generation on), `openai` (`images.generate`, `gpt-image-2`, `FRAMESMITH_IMAGE_OPENAI_MODEL` overrides, the standard size nearest the slot's shape), and `command` through `FRAMESMITH_IMAGE_COMMAND`, read like FR-B2, which gets `{ prompt, width, height, out }` on stdin and writes a picture to `out`. `width` and `height` are the size that will be saved. Each gives an error with its name and reason when it fails or makes no picture. | Unit with fakes; manual with Codex. |
| FR-C4 | The Codex image is found by run, not by the model's reply: `--json` reports the thread id, and the picture is the newest one written since the run began in `$CODEX_HOME/generated_images/<thread id>/`. framesmith reads it, deletes the regular files written there since the run began, one by one, and the folder if it is then empty; a folder that is a link is refused. A thread id that is not a UUID is refused. In this mode Codex reports its failures as `turn.failed` or `error` events, so the reason comes from there; when it answers without making a picture, the reason is its answer. | Unit: a fake that replies with a wrong path still yields the right file; another run's folder is untouched. |
| FR-C5 | The prompt sent is the agent's prompt plus the slot's shape, the canvas's background and accent colours when it has them, the style line, "no text, no logos", and a line against generic AI gloss and visual clutter. `style` is remembered per canvas when the image is saved, so later calls without one reuse it; an empty `style` forgets it. | Unit: two calls, one style; forgetting it. |
| FR-C6 | Saved as JPEG at quality 80 on white, scaled to cover the slot at 2x, never upscaled, longest side at most 1600 px, uncropped. Re-encoded in the existing Chrome page, as `canvas_diff` already does with a canvas element, so no new dependency. A file that is not a picture Chrome can read, or is over 50 MB, is an error. | Browser test: size and format for wide, tall, small and transparent pictures. |
| FR-C7 | The result gives the image's node id, its size and bytes, the provider, model, prompt sent and style, and what it replaced, not the image data. The same facts, with the time and a hash of the picture, are kept in `metadata.images[nodeId]`, outside the version hash; entries for nodes that no longer exist are dropped when the next picture is saved. Variants and copies start without them. | Unit. |
| FR-C8 | `read_nodes` shows an inline image longer than 500 characters as a short marker (`<inline image/jpeg, 238 KB>`) wherever it sits: an image node's `src`, a list row's `leading.image`, instance overrides. `batch_design` and `replace_matching_properties` refuse that marker in those places at any depth, before running any operation, so a batch that deletes a node and puts it back from what it read never loses the picture. | Unit: both directions. |
| FR-C9 | The canvas is read again after generation. If the canvas or the node is gone, or the slot now holds something else, nothing is written and the error says so. Edits made meanwhile are kept. | e2e: delete, fill and edit the slot during a fake run, in the global store and a bound repo. |

**Every slice** updates the tool docstrings, `INSTRUCTIONS`, `GOTCHAS`, `docs/GUIDELINES.md` and README in the same PR. The README shows the two mixed setups from the user stories. Every place that says "when an API key is configured" becomes "when a provider is configured". `test-discoverability.ts` gains the provider names.

### Non-goals (explicit scope cuts)

- **MCP sampling.** Asking the client's own model looks like the natural fit, but the 2026-07-28 MCP revision deprecated it.
- **A built-in Gemini provider.** Gemini CLI stopped serving free and Google AI plan users on 2026-06-18. Its replacement documents no image input for headless runs, and its stream input accepts text blocks only. The custom command covers it until then; a built-in one is one more entry once image input works.
- **Windows for built-in CLIs.** Nothing here was run on Windows, where installed CLIs are often `.cmd` files that cannot be started without a shell. API keys work there as today.
- **Editing images, transparency, several variations, batch fill.** One picture, one slot.
- **Critique as a gate.** The heuristic directive still decides alone, whatever the provider.

---

## 2. CLARIFY  (forks: decisions)

| # | Fork | Decision |
|---|------|----------|
| D1 | API keys | Kept, unchanged, beside the CLIs. *Victor, 2026-12-06.* |
| D2 | Images in this phase | Yes, after critique. *Victor, 2026-12-06.* |
| D3 | Which providers, and who can use which | Any provider, from any client, chosen per job by what it can do. Claude Code is built in on the same terms as Codex. *Victor, 2026-12-06.* The open point in Anthropic's terms is in §5. |
| D4 | Use a found CLI automatically, or ask | Ask once. *Precedent:* `canvas_revise` is opt-in and never runs implicitly because it costs the user money; plan quota is the same kind of cost. |
| D5 | Where the choice is saved | Per user, not per repo. A cloned repo must not decide which account or program runs on someone's machine. |
| D6 | Custom command through env only | An agent can call `ai_provider`. If it could save a command, text inside an imported page could end up choosing a program to run. |
| D7 | Fall back to another provider on failure | No. It would spend an account the user did not choose for that job. |
| D8 | Image format | JPEG. *Evidence:* a 1536×1024 test image was 3.5 MB as PNG and 0.8 MB as JPEG at quality 80; a 1086×1448 one was 2.1 MB as PNG and 0.24 MB as a 1200 px JPEG. |
| D9 | When images can be chosen | With slice C, not B. Until a provider can make images, an `images` choice would be a setting that does nothing. |
| D10 | Name of the Claude Code provider | `claude-code`. `FRAMESMITH_LLM_PROVIDER=claude` is ignored today and the Anthropic key is used; giving that value a meaning would move someone from their key to their plan without asking. |
| D11 | An unknown `FRAMESMITH_IMAGE_PROVIDER` | Stops, rather than being ignored like the critique one. Moving on could spend an account the user did not mean. |
| D12 | Use an `OPENAI_API_KEY` for images without asking | No. *Precedent:* D4. The critique uses a key unasked only because it already did. |

**Measured on 2026-12-06**, one run each, real prompts, committed viewer screenshots:

| Job | Codex | Claude Code |
|---|---|---|
| Judge, one screen | 13.7 s, parsed | 14.2 s, parsed |
| Flow, three screens | 12.3 s, parsed; notes lost at first (see §5) | 15.7 s, parsed, 6 notes |
| Revise | 5.5 s, 2 ops, all applied | 5.2 s, 9 ops, all applied |
| Image | 32.6 s, 1536×1024 | no built-in generator found |

Not run: `gpt-image-2` through the SDK (no key on the machine), and the Gemini CLIs (not installed).

---

## 3. PLAN  (technical: mapped to real symbols)

**New files.** `src/providers.ts` (types, table, selection, saved choice), `src/cli-provider.ts` (start, isolate, stop and read a CLI), `src/image-gen.ts` (prompt, target rules, re-encoding).

**Slice A.** Move the six adapters into two `complete` functions. `Provider`, `pickProvider` and `LLMJudgeUnavailableError` move to `providers.ts`. Prompts and parsers stay where they are. The three copies of the "No LLM provider configured" message become one. Tests rewritten because they stub the old tables: `test-llm-judge.ts`, `test-flow-critique.ts`. Capture the FR-A2 request bodies on master first.

**Slice B.** `cli-provider.ts` starts the child detached and kills by process group, as `scripts/run-tests.ts:128` does. `pickProvider` becomes `resolveProvider(requested?)`, returning a provider with its reason or throwing the "found, ask first" answer; slice C adds the job. Handlers: `canvas_evaluate`, `project_evaluate`, `canvas_revise`, and the new `ai_provider`. Each CLI picks its own model unless `FRAMESMITH_LLM_CODEX_MODEL` or `FRAMESMITH_LLM_CLAUDE_CODE_MODEL` is set; the stamped verdict records the provider next to the model. New tests: `test/unit/test-providers.ts`, `test/unit/test-cli-provider.ts`, `test/e2e/test-ai-provider.ts`, `test/manual/test-cli-live.ts`.

**Slice C.** `providers.ts` selects by job; `src/image-gen.ts` holds the target rules, prompt and encoding. The slot's size comes from `computeLayout` (`screenshot.ts:255`). Writing `src` as a data URI is enough for storage: bound repos already move it to `.framesmith/assets/` (`externalizeAssets`, `assets.ts`). `read_nodes` gets its marker in `trimDepth` (`index.ts:2611`). New tests: `test/unit/test-image-gen.ts`, `test/browser/test-image-encode.ts`, `test/e2e/test-generate-image.ts`.

---

## 4. TASKS

1. Slice A: capture request bodies on master; `providers.ts`; delete the three tables; cancellation.
2. Slice B: `cli-provider.ts` with the fake-CLI tests for isolation, environment, limits and errors.
3. Slice B: `codex`, `claude-code` and `command` providers; flow names.
4. Slice B: selection order, ask-once note, `ai_provider`, `provider` parameters.
5. Slice B: live Codex and Claude Code runs of judge, flow and revise, results in the PR.
6. Slice C: target rules, prompt and remembered style, `generate_image`.
7. Slice C: Codex, OpenAI and command image providers; re-encoding.
8. Slice C: `read_nodes` marker and its `batch_design` guard.
9. Slice C acceptance: the catalogue scaffold with every media slot filled through Codex, CLEAN in `canvas_evaluate`, total asset size stated in the PR. Tick the Phase 14 item.

Each slice: docs in the same PR, then the docs-steward audit.

---

## 5. ANALYZE  (risks and checks)

- **Flow notes can vanish quietly.** `parseFlowRubric` drops a note whose screen name is not an exact match. In the first Codex run the prompt listed screens as "Screen: Gallery" and no notes survived; with bare names, all three came back. FR-B9 pins this.
- **Client timeouts.** Codex's default limit for an MCP tool call is 60 s. From the timings above, model time for `canvas_revise` is about 34 s for one pass, 54 s for two and 73 s for three, before rendering. One pass (the default) fits. The docs tell Codex users to raise `tool_timeout_sec` for more passes and for images. Accepted passes are already saved as they happen, and FR-A3 stops the rest.
- **Read-only is not "no access".** With the FR-B3 settings, Codex was asked to read a text file outside its folder and to create a file, and both failed. It can still open local image files. Text in a screenshot could try to steer it, but it has no shell and no web search, and its answer is only parsed as scores or run as `batch_design` ops.
- **The question is asked by the agent.** framesmith tells the agent to ask the user before saving a choice, but cannot check that it did. An agent that ignores this could also start the CLI from its own shell. The docs say so, and D6 keeps the part that could start an unknown program out of reach.
- **CLI flags change.** The arguments are pinned by test against fakes, which cannot notice a new CLI release. The live manual test is rerun before each framesmith release, and FR-B10 makes a break visible.
- **Scores differ between models.** On the same screen Codex gave 80 and Claude Code 76. The verdict records provider and model, so a change of score can be traced to a change of judge.
- **Vendor terms.** OpenAI documents `codex exec` for scripts and says it reuses the saved login, though it recommends API keys for automation and does not mention third-party tools. Anthropic's legal page does not permit third-party developers "to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users", and also says a user may sign in to the unmodified Claude Code with their own plan. Neither clearly covers a local tool that starts the user's own `claude -p`. framesmith starts the official program only after the user chooses it and never touches credentials. If Anthropic says no, removing it is one table entry, and the other providers are unaffected.
- **Regenerating leaves files behind in a bound repo.** A picture that is replaced stays in `.framesmith/assets/`, as any replaced inline image already does. Pictures are small (about 50 KB for a catalogue card), and removing one safely means checking every canvas in the repo.
- **A cancelled Codex image may leave its picture** in `generated_images`, because the run ends before framesmith learns its folder.
- **Components.** A card inside a component instance is not a target. Fill the picture before `create_component`, or use plain frames.
- **Generated pictures are not facts.** A made-up product or person can mislead in a real screen. The tool docs say generated images are stand-ins until the user approves them.
