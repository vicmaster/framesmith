# Choosing who does the critique and the images

framesmith can ask an AI for a vision critique of a design (`canvas_evaluate` with `mode: "llm"`, `canvas_revise`, `project_evaluate`) and to make pictures (`generate_image`). Both are optional, and you choose who does each with [`ai_provider`](REFERENCE.md#ai_provider).

## Choosing who makes the images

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

## Choosing who does the critique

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

- Each critique uses some of your plan's quota and sends that service screenshots of the whole page: one, or up to eight for a long page, which uses more. `canvas_revise` also sends the design's structure and text.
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

Send `system` and `user` to the model as they are, with the images in order, and pass its reply through unchanged. `system` already tells the model the format: a JSON object for a critique, `batch_design` edits for `canvas_revise`. A critique of several screens has one image per screen, each with its `name`, and `user` lists the names; otherwise `name` is `null`. A long page comes as several unnamed images, top to bottom, and `user` says so. To report a failure, exit with a code other than 0: the last line of stderr is shown. The images are deleted when the program ends.

Unlike Codex and Claude Code, your program is not restricted: it has your user's access and the server's environment, API keys included. The temp folder and the limits are the same.

**Which one is used:** the `provider` argument of `canvas_evaluate`, `project_evaluate` or `canvas_revise`, then `FRAMESMITH_LLM_PROVIDER` (a name from the table) or `FRAMESMITH_LLM_COMMAND`, then your saved choice, then an API key. The argument can name `codex`, `claude-code` or `command` only if you have chosen it. If the one that applies can't run or fails, you are told; framesmith never switches to another by itself.

Adding a built-in provider is one entry in the `providers` table in `src/providers.ts`.
