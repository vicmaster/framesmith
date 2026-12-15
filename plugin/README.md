# framesmith for Claude

framesmith gives Claude a visual design canvas. Before any code is written, Claude asks about your product, rolls a design direction from your product's world, builds the screen from vetted patterns, and holds it to a quality gate, so you review a real design in your browser and agree on it first. Designs are plain HTML/CSS and open JSON, stored on your machine.

This plugin adds one MCP server and nothing else: no skills, hooks or agents. The server is the framesmith npm package, pinned to the release this plugin version ships with, and started with `npx`. It is the same server framesmith runs in any other MCP client.

## Install

In a Claude Code session:

```
/plugin install framesmith --marketplace vicmaster/framesmith
```

Or from a terminal: `claude plugin install framesmith --marketplace vicmaster/framesmith`. Use the plugin or `npx framesmith install`, not both: their tool names differ.

## What it runs and what it sends

- **Your designs stay local.** Canvases are saved as JSON in `~/.framesmith/`, or in a `.framesmith/` folder inside a repository you bind. framesmith has no account and no server of its own.
- **Fonts.** When a design names a font, framesmith fetches it by name from Google Fonts and caches it in `~/.framesmith/fonts/`.
- **A browser for screenshots.** framesmith uses the Chrome, Chromium or Edge already installed. On a machine with none, the first screenshot downloads Chrome for Testing once (about 200 MB) from Google's download host into `~/.framesmith/browsers/`.
- **Optional AI critique and images, only if you choose them.** framesmith can send screenshots of a design's whole page to an AI for a critique, or ask one to make pictures. Nothing is sent until you pick a provider (an Anthropic or OpenAI API key, or the Codex or Claude Code program you are logged in to). The provider then receives the screenshots, and for a revision the design's structure and text.

## More

Documentation, the full tool reference and other ways to install: https://github.com/vicmaster/framesmith

framesmith is MIT licensed.
