# framesmith

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT) [![Release](https://img.shields.io/github/v/release/vicmaster/framesmith)](https://github.com/vicmaster/framesmith/releases) [![MCP](https://img.shields.io/badge/MCP-compatible-1f4838)](https://modelcontextprotocol.io) [![CI](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml/badge.svg)](https://github.com/vicmaster/framesmith/actions/workflows/ci.yml)

**Your AI coding agent designs the screen before it writes the code.** framesmith is an open-source MCP server that gives the agent a visual canvas, a design direction from your product's world, and a quality bar it must clear before it shows you anything. You review a real design in your browser, agree on it, and only then does the code get written.

It works with any MCP client: Claude Code, Codex, Cursor, Windsurf, VS Code, Claude Desktop, Gemini CLI and more. Designs are plain HTML/CSS and open JSON in your repo. MIT licensed.

See it at **[framesmith.dev](https://framesmith.dev)**. The site was designed in framesmith, and [its canvases](https://github.com/vicmaster/framesmith-website/tree/master/.framesmith/site) are open too.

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
- **A browser viewer** with a quality inspector, a design-system panel and point-and-tell comments, and a one-file review to send to someone who has nothing installed. [docs/VIEWER.md](docs/VIEWER.md)
- **An optional second opinion.** A vision critique and generated images, on an API key or the Codex or Claude Code plan you already have. [docs/AI-PROVIDERS.md](docs/AI-PROVIDERS.md)
- **Design that stays honest.** Import from shipped HTML, check the live page for drift, and record approvals by content hash, with CLI gates for CI. [canvas_check_drift](docs/REFERENCE.md#canvas_check_drift)

## Gallery

Every screen here was built by an agent. The first three came from unattended runs on a brief of about 200 words: the agent rolled its own direction from the product's world, built the screen and its states, and stopped only when every gate passed: `READY` in detailed mode, with the direction review passed. The [gallery page](docs/GALLERY.md) has more, including screens built before directions existed.

![Cadence, a podcast episode editor built as a desktop app in framesmith, on a deep green-charcoal ground with ridged, foam-like lanes: a chapter list and a cleanup panel (38 filler words, 6 long pauses) on the left, a transcript in the middle with struck-through cuts marked in red, show notes and an export panel with a loudness meter on the right, and below them a timeline of four audio tracks with lime-bright waveforms, chapter markers and a playhead.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-cadence.png?v=1)

> **Cadence**, a podcast episode editor (a desktop app). Its direction, "Foam Booth", is the acoustic foam of a home recording closet: a calm, absorbent room where the only bright thing is the voice.

![The product page of Marrow, a coffee roaster, built in framesmith on a hessian-coloured ground: the coffee's origin as a stencilled sack label (CAFÉ DE COLOMBIA, NET 70 KG, a huge blue HUILA, FINCA LA ESPERANZA, lot, process, altitude and harvest, next roast Tue 15 Dec) beside a buy box with the price, bag size, grind and purchase options as selectable cards, a delivery interval, and an Add to cart button.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-marrow.png?v=1)

> **Marrow**, a coffee roaster's product page. Its direction is the jute sack green coffee ships in, so the coffee arrives as a stencilled origin label from one farm.

![Three phone screens of Tandem, a shared grocery list built in framesmith, side by side: the home screen, where a drenched red band shaped like a hand basket fills with yellow slots as items are picked (9 of 23) above the items still on the shelf, grouped by aisle; the empty state, which reads A fresh week with a Copy last week's list button; and the loading state with placeholder rows.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-tandem.png?v=1)

> **Tandem**, a grocery list a household shares (a phone app), with its empty and loading states. Its direction is the red hand basket: the top of the screen is the basket, and it fills as you pick things up.

![A landing page built in framesmith for Sorrel, an invented shop that reprints old botanical plates, shown in two columns. Left: a brushed copper plate with the headline "Cut in copper, printed for your wall.", its first line cut as engraved lines, beside a crown imperial flower that is half engraving in the copper and half the finished colour print; a grid of eight botanical prints with names and prices; and a near-black section, "Cut, inked and pulled", with an engraver lifting a curl of copper and a fern in white line. Right: three rooms with the prints framed on their walls, one lily print in three sizes drawn to scale, and the shop name engraved large across the foot.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-sorrel.jpg?v=1)

> **Sorrel**, a landing page for an invented shop that reprints old botanical plates. Its direction is the copper plate an engraver cuts. The prints are real and in the public domain; the rooms they hang in were made with `generate_image`.

![A landing page built by an agent in framesmith for Pausa, a fictional pair of headphones, shown in two columns on near-black. Left: an opening of three panels (the line "Meet Pausa. Headphones with one button.", a close-up of a black ear cup with one vermilion button, and a phone running the Pausa app against vermilion felt), the headphones lying on black glass, a line chart of train noise dropping from about 80 to 40 dB when the button is pushed, and a person standing still on a blurred platform. Right: a finger on the button, a battery bar chart, the knitted cushion, every part of the headphones floating apart beside "Six screws. No glue.", and an order panel with two colours, a price and a button.](https://raw.githubusercontent.com/vicmaster/framesmith/master/docs/framesmith-landing.jpg?v=1)

> **Pausa**, a landing page for headphones that don't exist. All eight pictures were made with `generate_image`.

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
