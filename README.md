# framesmith

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT) [![Release](https://img.shields.io/github/v/release/vicmaster/framesmith)](https://github.com/vicmaster/framesmith/releases) [![MCP](https://img.shields.io/badge/MCP-compatible-1f4838)](https://modelcontextprotocol.io) [![CI](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml/badge.svg)](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml)

**Your AI coding agent designs the screen before it writes the code.** framesmith is an open-source MCP server that gives the agent a visual canvas, a design direction from your product's world, and a quality bar it must clear before it shows you anything. You review a real design in your browser, agree on it, and only then does the code get written.

It works with any MCP client: Claude Code, Codex, Cursor, Windsurf, VS Code, Claude Desktop, Gemini CLI and more. Designs are plain HTML/CSS and open JSON in your repo. MIT licensed.

![The first screen of three landing pages for framesmith, side by side, each built by an agent in framesmith from the same brief around a different design direction. Left: a blueprint-blue drafting sheet, the headline "Design the screen. Approve it. Then write the code." beside an empty-state screen annotated with yellow dimension lines and spacing callouts, and the install command in a title block. Middle: a cool grey press proof, the headline "Approve the design before your agent writes the code." beside a notifications screen framed by crop marks and registration targets, with a stamp reading READY, approved for build. Right: a paint-chip strip, the headline "Stop shipping UI that looks AI-generated." over ten teal swatch cards fanning from Seed 50 to Seed 900.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-directions.jpg?v=1)

> One brief, three directions: three agents got the same brief, a landing page for framesmith itself, and each rolled a design direction before drawing anything. framesmith picked a drafting sheet, a printer's press proof and a paint-chip strip by seed, so none of them landed on the generic look.

## Install

```bash
npx framesmith install
```

It finds the MCP clients on your machine, asks which to set up, and finishes by rendering a canvas, so you know it works. It never damages a config file: it backs it up and changes only the framesmith entry.

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=framesmith&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImZyYW1lc21pdGgiXX0%3D) [![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_framesmith-0098FF?logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522framesmith%2522%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522framesmith%2522%255D%257D)

In Claude Code you can also install it as a plugin: `claude plugin install framesmith --marketplace vicmaster/framesmith`.

You need Node 22.12 or newer. Screenshots use the Chrome, Chromium or Edge you already have; with none, framesmith downloads Chrome once. To check everything later, run `npx framesmith doctor`. Every other way to install, client by client: [docs/INSTALL.md](docs/INSTALL.md).

## The first thing to ask

Restart your client, then ask your agent:

> Use framesmith to design the home screen of my app.

Here is what happens next:

1. **It asks about your product, not about colours.** Who it is for and what the screen must do.
2. **It rolls a direction.** Several concepts, each built around an object or material from your product's world. framesmith picks one by seed, so the model's own favourite look doesn't win by default. You can choose another.
3. **It builds from a vetted pattern**, in a design system generated from that direction: real icons, fonts, form controls, charts and components.
4. **It holds itself to the bar.** `canvas_evaluate` scores the screen, catches the tells of machine-made UI, demands empty and loading states, and checks the build against its direction. The agent fixes everything and presents only when the verdict is `READY`.
5. **You review it in the viewer.** The agent gives you a link to the canvas in your browser, where you leave comments pinned to elements, and the agent addresses them.

## What you get

- **A design direction for every project.** `design_direction` rolls concepts from the product's world, and the review checks the build actually carries the idea. [How it works](docs/REFERENCE.md#design_direction)
- **Vetted starting points.** 11 page patterns, 6 phone screens and 6 desktop-app screens, each scoring above 95 with no cliché tells. [Patterns](docs/REFERENCE.md#list_structures)
- **A quality gate, not a vibe check.** Craft, contrast in both themes, cliché tells, state coverage, usability floors, stress tests with hostile content. [canvas_evaluate](docs/REFERENCE.md#canvas_evaluate)
- **Design systems from one seed.** Colours, fonts, type roles, radius, depth and motion, dark theme included, every colour pair AA by construction. [generate_design_system](docs/REFERENCE.md#generate_design_system)
- **Web pages, phone screens and desktop apps**, each judged by its own rules. [canvas_create](docs/REFERENCE.md#canvas_create)
- **A browser viewer** with a quality inspector, a design-system panel and point-and-tell comments. [docs/VIEWER.md](docs/VIEWER.md)
- **An optional second opinion.** A vision critique and generated images, on an API key or the Codex or Claude Code plan you already have. [docs/AI-PROVIDERS.md](docs/AI-PROVIDERS.md)
- **Design that stays honest.** Import from shipped HTML, check the live page for drift, and record approvals by content hash, with CLI gates for CI. [canvas_check_drift](docs/REFERENCE.md#canvas_check_drift)

## Gallery

Every screen below was built end-to-end by an agent in framesmith and cleared every gate. The [gallery page](docs/GALLERY.md) tells the story of each one.

![A customer-support dashboard built by an agent in framesmith, light theme: sidebar with grouped navigation and an account row, four KPI cards (tickets resolved, first reply, SLA breaches, CSAT) with sparklines and tinted delta pills, a tickets-per-day bar chart with a highlighted day and a floating tooltip, a data-bound tickets-by-channel donut with a center total and legend, an agent-workload table with tinted status chips, and a top-performers panel. Generated from one seed (#2563EB) on the "technical" personality.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-support-dashboard.png?v=2.0)

![A specialty-coffee checkout built by an agent in framesmith, light theme: a masthead with the store mark and a secure-checkout note, a form column with Contact, Delivery and Payment sections — real radio, checkbox and input controls, a two-option delivery-speed selector — beside a sticky order summary listing two line items, subtotal, free delivery, a first-order credit, the total, and a Place order button, with a gift-code card beneath. Generated from one seed (#A24B1E) on the "soft" personality and stamped with the commerce genre.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-checkout.png?v=2.1)

![A trail-running app's home screen built by an agent in framesmith, one phone screen shown in light and dark side by side: a status bar, a "Good morning, Fiona" large title with a notifications bell, a This week card reading 42.8 km with a progress bar toward a 55 km goal, a two-by-two grid of Start run, Routes, Plan and Gear buttons, a daily-distance bar chart with Saturday highlighted, the start of a recent-runs list, and a pinned tab bar with a raised centre start-run button above the home indicator.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-mobile.png?v=2.4)

![An issue tracker built in framesmith as a desktop app, light theme: a sidebar with the Fieldwork mark, Inbox, My issues (active, 12), Reviews and Roadmap, a Projects group with coloured identity dots and counts, and Settings with the signed-in account at the bottom; a My issues list with Filter and New issue buttons, Active / Backlog / Done tabs with counts, and eight issue rows each showing a priority icon, a one-line title, a monospace key and project, a status chip and an assignee avatar, the first row selected; and an issue detail pane with a breadcrumb, the title "Battery reading drifts after OTA update", Details / Activity / Linked tabs, an inspector of property rows (status and priority selects, assignee, labels, a due-date field, a notify toggle), a description, an activity feed and a comment box. Generated from one seed (#15803D) on the "technical" personality.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-desktop-app.png?v=2.5)

![A landing page built by an agent in framesmith for Pausa, a fictional pair of headphones, shown in two columns on near-black. Left: an opening of three panels (the line "Meet Pausa. Headphones with one button.", a close-up of a black ear cup with one vermilion button, and a phone running the Pausa app against vermilion felt), the headphones lying on black glass, a line chart of train noise dropping from about 80 to 40 dB when the button is pushed, and a person standing still on a blurred platform. Right: a finger on the button, a battery bar chart, the knitted cushion, every part of the headphones floating apart beside "Six screws. No glue.", and an order panel with two colours, a price and a button.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-landing.jpg?v=1)

> A customer-support dashboard, a checkout, a phone app, a desktop issue tracker and a landing page whose eight pictures were made with `generate_image`. Each came from one seed colour and a personality.

## How it works

```
MCP client → stdio → framesmith server
                        ↓
              Scene graph (open JSON, in your repo)
                        ↓
              HTML/CSS renderer
                        ↓
              Headless Chrome → PNG, judged and shown in the viewer
```

## Documentation

| | |
|---|---|
| [docs/INSTALL.md](docs/INSTALL.md) | Install, update, uninstall and `doctor`, and the config block for each client |
| [docs/REFERENCE.md](docs/REFERENCE.md) | Every tool, node type and option, the workflow and the environment variables |
| [docs/VIEWER.md](docs/VIEWER.md) | The browser viewer: panels, comments, routes and API |
| [docs/AI-PROVIDERS.md](docs/AI-PROVIDERS.md) | Choosing who does the vision critique and who makes the images |
| [docs/GUIDELINES.md](docs/GUIDELINES.md) | The authoring guide agents read from the server |
| [docs/GALLERY.md](docs/GALLERY.md) | How each screen in the gallery was made |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Building from source, the tests and the conventions |

## Who built this

Built by [Victor Velázquez](https://victorvelazquez.dev) — COO at [MagmaLabs](https://www.magmalabs.io) and author of [*The Agentic Engineer*](https://leanpub.com/theagenticengineer).

## License

MIT — see [LICENSE](LICENSE).

Copyright (c) 2026 Victor Velazquez.
