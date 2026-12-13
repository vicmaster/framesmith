// Phase 37 slice B: the setup commands.
//
//   framesmith install   [--client <name>]... [--yes] [--dry-run]
//   framesmith uninstall [--client <name>]... [--yes] [--dry-run]
//   framesmith update    [--dry-run]
//   framesmith doctor
//
// install adds framesmith to the MCP clients on this machine, then proves it
// works by starting the server and rendering one small canvas in a throwaway
// home. doctor runs that check on its own.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { findBrowser, searchBrowser, systemDeps, type Place } from './browser.js';
import {
  CLAUDE_PLUGIN_INSTALL, CLIENTS, CLIENT_IDS, applyChange, describe, isConfigured, isPresent, npxCopies, planChange, realMachine, serverEntry,
  type Client, type Machine, type ServerEntry,
} from './install.js';

export const FIRST_ASK = 'Use framesmith to design the home screen of my app.';

export interface Io {
  out(line: string): void;
  /** Whether a person is there to answer questions. */
  interactive: boolean;
  ask(question: string): Promise<string>;
}

export type RenderCheck = { ok: true; seconds: number } | { ok: false; problem: string };

export interface SetupDeps {
  machine: Machine;
  io: Io;
  /** The browser a client should be pointed at, without downloading one. */
  browser(): Promise<Place | null>;
  /** Start the server and render one canvas with this browser (none: let the server find one). */
  render(chromePath: string | undefined): Promise<RenderCheck>;
  nodeVersion: string;
}

export const SETUP_COMMANDS = ['install', 'uninstall', 'update', 'doctor'] as const;

export const SETUP_USAGE = `framesmith setup:

  framesmith install     Add framesmith to the MCP clients on this machine, then
                         check it works by rendering a canvas.
  framesmith uninstall   Remove framesmith from those clients.
  framesmith update      Clear framesmith from the npx cache, so each client
                         fetches the latest version on its next start.
  framesmith doctor      Check Node, the browser and a real render, and list
                         the clients framesmith is set up in.

  Flags (install, uninstall):
    --client <name>   only this client (repeatable): ${CLIENT_IDS.join(', ')}
    --yes             every client found, without asking
    --dry-run         print every change, write nothing (update too)`;

interface Flags { clients: string[]; yes: boolean; dryRun: boolean }

function parse(args: string[]): Flags | { error: string } {
  const flags: Flags = { clients: [], yes: false, dryRun: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--yes' || a === '-y') flags.yes = true;
    else if (a === '--dry-run') flags.dryRun = true;
    else if (a === '--client') {
      const id = args[++i];
      if (!id) return { error: '--client needs a name' };
      if (!CLIENT_IDS.includes(id)) return { error: `Unknown client "${id}". Known: ${CLIENT_IDS.join(', ')}` };
      flags.clients.push(id);
    } else return { error: `Unknown flag ${a}\n\n${SETUP_USAGE}` };
  }
  return flags;
}

const byId = (id: string): Client => CLIENTS.find((c) => c.id === id)!;

/** The clients to act on: named, all present (--yes), or picked at the prompt. */
async function pick(flags: Flags, deps: SetupDeps, verb: 'install' | 'uninstall'): Promise<Client[] | { error: string }> {
  if (flags.clients.length) return flags.clients.map(byId);

  const present = CLIENTS.filter((c) => isPresent(c, deps.machine) && (verb === 'install' || isConfigured(c, deps.machine)));
  if (present.length === 0) return [];
  if (flags.yes) return present;
  if (!deps.io.interactive) {
    return { error: `framesmith ${verb} is not running in a terminal, so it cannot ask: pass --client <name> or --yes.` };
  }

  deps.io.out(verb === 'install' ? 'MCP clients found on this machine:' : 'framesmith is set up in:');
  present.forEach((c, i) => deps.io.out(`  ${i + 1}. ${c.name}`));
  const answer = (await deps.io.ask(`${verb === 'install' ? 'Add framesmith to' : 'Remove framesmith from'} which? [all] (numbers like 1,3, or "none"): `)).trim().toLowerCase();
  if (answer === '' || answer === 'all') return present;
  if (answer === 'none' || answer === 'n') return [];
  const chosen = answer.split(/[\s,]+/).map((n) => present[Number(n) - 1]);
  if (chosen.some((c) => !c)) return { error: `"${answer}" is not a list of numbers from 1 to ${present.length}.` };
  return [...new Set(chosen)];
}

export async function runSetup(command: string, args: string[], deps: SetupDeps): Promise<number> {
  const flags = parse(args);
  if ('error' in flags) { deps.io.out(flags.error); return 2; }

  if (command === 'doctor') return doctor(deps);
  if (command === 'update') return update(flags, deps);
  return command === 'install' ? install(flags, deps) : uninstall(flags, deps);
}

async function install(flags: Flags, deps: SetupDeps): Promise<number> {
  const { io, machine } = deps;
  const browser = await deps.browser();
  // A browser found in a download cache is not pinned: caches get emptied, and a
  // pinned path that is gone is an error, while the server finds the cache itself.
  const pinned = browser && !browser.cache ? browser.path : undefined;
  const entry = serverEntry(pinned);

  const clients = await pick(flags, deps, 'install');
  if ('error' in clients) { io.out(clients.error); return 2; }
  if (clients.length === 0) {
    io.out('No MCP client to set up. framesmith knows: ' + CLIENTS.map((c) => c.name).join(', ') + '.');
    io.out(`For any other client, add a stdio server that runs: ${entry.command} ${entry.args.join(' ')}`);
    return 1;
  }

  const changes = clients.map((c) => planChange(c, machine, entry, 'install'));
  changes.forEach((c) => io.out(describe(c)));
  if (clients.some((c) => c.id === 'claude-code')) {
    io.out(`Claude Code: to use the framesmith plugin instead, run \`${CLAUDE_PLUGIN_INSTALL}\` (one or the other, not both: their tool names differ).`);
  }
  if (pinned) io.out(`Browser: ${browser!.label} at ${pinned} (written as FRAMESMITH_CHROME_PATH).`);
  else if (browser) io.out(`Browser: ${browser.label} at ${browser.path}.`);
  else io.out('Browser: none found yet. The check below finds one, or downloads Chrome once (about 200 MB) into ~/.framesmith/browsers/.');
  if (flags.dryRun) { io.out('\nDry run: nothing was written.'); return 0; }

  const problems = changes.map((c) => applyChange(c, machine)).filter((p): p is string => !!p);
  problems.forEach((p) => io.out(p));

  const done = changes.filter((c) => c.action === 'write' || c.action === 'run' || (c.action === 'skip' && c.reason === 'already set up'));
  const check = await deps.render(pinned);
  io.out('');
  if (!check.ok) {
    io.out(`framesmith is configured, but a test render failed:\n${check.problem}`);
    return 1;
  }
  if (problems.length) {
    io.out(`The test render worked, but ${problems.length === 1 ? 'one client' : 'some clients'} could not be set up (above).`);
    return 1;
  }
  if (done.length === 0) {
    io.out('The test render worked, but no client was set up: paste the snippets above.');
    return 1;
  }
  io.out(`Ready. A test render took ${check.seconds}s.`);
  io.out(`Restart ${done.map((c) => c.client.name).join(', ')} so ${done.length === 1 ? 'it loads' : 'they load'} framesmith, then ask your agent:`);
  io.out(`  "${FIRST_ASK}"`);
  return 0;
}

async function uninstall(flags: Flags, deps: SetupDeps): Promise<number> {
  const clients = await pick(flags, deps, 'uninstall');
  if ('error' in clients) { deps.io.out(clients.error); return 2; }
  if (clients.length === 0) { deps.io.out('framesmith is not set up in any client framesmith knows.'); return 0; }

  const changes = clients.map((c) => planChange(c, deps.machine, serverEntry(), 'uninstall'));
  changes.forEach((c) => deps.io.out(describe(c)));
  if (flags.dryRun) { deps.io.out('\nDry run: nothing was written.'); return 0; }

  const problems = changes.map((c) => applyChange(c, deps.machine)).filter((p): p is string => !!p);
  problems.forEach((p) => deps.io.out(p));
  if (!problems.length) deps.io.out('\nDone. Restart those clients. Your canvases stay in ~/.framesmith/.');
  return problems.length ? 1 : 0;
}

function update(flags: Flags, deps: SetupDeps): number {
  const copies = npxCopies(deps.machine);
  if (copies.length === 0) {
    deps.io.out('No copy of framesmith in the npx cache: each client fetches the latest version on its next start.');
    return 0;
  }
  copies.forEach((c) => deps.io.out(`Remove framesmith ${c.version} from the npx cache: ${c.dir}`));
  if (flags.dryRun) { deps.io.out('\nDry run: nothing was removed.'); return 0; }

  copies.forEach((c) => deps.machine.remove(c.dir));
  deps.io.out('\nDone. Restart your MCP clients: each fetches the latest framesmith on its next start.');
  return 0;
}

async function doctor(deps: SetupDeps): Promise<number> {
  const { io, machine } = deps;
  const problems: string[] = [];

  const [major, minor] = deps.nodeVersion.split('.').map(Number);
  const nodeOk = major > 22 || (major === 22 && minor >= 12);
  io.out(`Node ${deps.nodeVersion}: ${nodeOk ? 'ok' : 'too old'}`);
  if (!nodeOk) problems.push('framesmith needs Node 22.12 or newer. Install it from https://nodejs.org, then restart your MCP clients.');

  const browser = await deps.browser();
  io.out(browser ? `Browser: ${browser.label} at ${browser.path}` : 'Browser: none found yet; the render below downloads Chrome once.');
  const check = await deps.render(browser && !browser.cache ? browser.path : undefined);
  io.out(check.ok ? `Render: ok (${check.seconds}s)` : 'Render: failed');
  if (!check.ok) problems.push(check.problem);

  const present = CLIENTS.filter((c) => isPresent(c, machine));
  for (const c of present) io.out(`${c.name}: ${isConfigured(c, machine) ? 'framesmith is set up' : 'found, framesmith not set up (run: npx framesmith install)'}`);
  if (present.length === 0) io.out('No MCP client framesmith knows was found on this machine.');

  io.out('');
  if (problems.length) {
    io.out(`Problems:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    return 1;
  }
  io.out(`Ready. Ask your agent: "${FIRST_ASK}"`);
  return 0;
}

// ---- The real machine ----

/** The server entry of this very package: dist/index.js, or src/index.ts under tsx. */
function ownEntry(): string {
  const here = fileURLToPath(import.meta.url);
  return join(dirname(here), here.endsWith('.ts') ? 'index.ts' : 'index.js');
}

/** Start this package's server as an MCP client would, in a throwaway home, and
 * render one small canvas through it. */
export async function renderThroughServer(chromePath: string | undefined): Promise<RenderCheck> {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');

  const started = Date.now();
  const home = mkdtempSync(join(tmpdir(), 'framesmith-doctor-'));
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  Object.assign(env, { FRAMESMITH_HOME: home, CANVAS_MCP_PROJECT_DIR: home, FRAMESMITH_VIEWER_URL: 'http://127.0.0.1:9' });
  if (chromePath) env.FRAMESMITH_CHROME_PATH = chromePath;

  const client = new Client({ name: 'framesmith-doctor', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [...process.execArgv, ownEntry()], cwd: home, env, stderr: 'pipe' });
  let stderr = '';
  transport.stderr?.on('data', (d) => { stderr += d; });

  type Result = { content: { type: string; text?: string }[]; isError?: boolean };
  const call = async (name: string, args: Record<string, unknown>): Promise<Result> => {
    const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 300_000 }) as Result;
    if (r.isError) throw new Error(r.content.map((c) => c.text ?? '').join('\n'));
    return r;
  };

  try {
    await client.connect(transport);
    const created = JSON.parse((await call('canvas_create', { name: 'framesmith doctor', width: 480, height: 200 })).content[0].text ?? '{}');
    await call('batch_design', { canvasId: created.canvasId, operations: 'I("document", { type: "text", content: "framesmith works", fontSize: 32 })' });
    const shot = await call('screenshot', { canvasId: created.canvasId });
    if (!shot.content.some((c) => c.type === 'image')) throw new Error('the screenshot returned no image');
    return { ok: true, seconds: Math.round((Date.now() - started) / 100) / 10 };
  } catch (err) {
    const detail = (err as Error).message || stderr.trim().split('\n').slice(-5).join('\n');
    return { ok: false, problem: detail };
  } finally {
    await client.close().catch(() => {});
    rmSync(home, { recursive: true, force: true });
  }
}

export function realDeps(): SetupDeps {
  return {
    machine: realMachine(),
    io: {
      out: (line) => process.stdout.write(`${line}\n`),
      interactive: !!process.stdin.isTTY && !!process.stdout.isTTY,
      ask: async (question) => {
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        try { return await rl.question(question); } finally { rl.close(); }
      },
    },
    browser: async () => (await searchBrowser(systemDeps())).found,
    // doctor and install resolve the browser here, downloading into the real
    // ~/.framesmith/browsers/ if needed, so the throwaway home never holds a Chrome.
    render: async (chromePath) => {
      let path = chromePath;
      if (!path) {
        try { path = (await findBrowser()).path; } catch (err) { return { ok: false, problem: (err as Error).message }; }
      }
      return renderThroughServer(path);
    },
    nodeVersion: process.versions.node,
  };
}
