// Phase 37 slice B: `framesmith install` / `uninstall` / `update`. One table of
// MCP clients: how to tell each is on this machine, and how to add framesmith to
// it (its own CLI, a JSON config file, or a snippet to paste). Every path writes
// the same server, `npx -y framesmith`, so every client runs the same framesmith.
//
// Everything that touches the machine goes through `Machine`, so the tests run
// each client against fixture files in a temp folder with fake programs.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { findProgram } from './cli-provider.js';

export const SERVER_COMMAND = 'npx';
export const SERVER_ARGS = ['-y', 'framesmith'];

/** The other way into Claude Code: the plugin in this repo (.claude-plugin/), which runs the same server. */
export const CLAUDE_PLUGIN_INSTALL = 'claude plugin install framesmith --marketplace vicmaster/framesmith';

/** The server entry every client gets. */
export interface ServerEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export function serverEntry(chromePath?: string): ServerEntry {
  return {
    command: SERVER_COMMAND,
    args: [...SERVER_ARGS],
    ...(chromePath ? { env: { FRAMESMITH_CHROME_PATH: chromePath } } : {}),
  };
}

/** What install reads and changes on the machine. */
export interface Machine {
  home: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  exists(path: string): boolean;
  /** The file's text, or null when there is none. */
  read(path: string): string | null;
  write(path: string, text: string): void;
  copy(from: string, to: string): void;
  remove(path: string): void;
  list(dir: string): string[];
  /** A program's path on PATH, or undefined. */
  program(name: string): string | undefined;
  run(program: string, args: string[]): { status: number | null; output: string };
  now(): Date;
}

export function realMachine(): Machine {
  return {
    home: homedir(),
    platform: process.platform,
    env: process.env,
    exists: existsSync,
    read: (path) => { try { return readFileSync(path, 'utf-8'); } catch { return null; } },
    write: (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); },
    copy: copyFileSync,
    remove: (path) => rmSync(path, { recursive: true, force: true }),
    list: (dir) => { try { return readdirSync(dir); } catch { return []; } },
    program: (name) => findProgram(name) ??
      (process.platform === 'win32' ? findProgram(`${name}.cmd`) ?? findProgram(`${name}.exe`) : undefined),
    run: (program, args) => {
      const r = spawnSync(program, args, { encoding: 'utf-8', timeout: 60_000, input: '', shell: /\.cmd$/i.test(program) });
      return { status: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}`.trim() };
    },
    now: () => new Date(),
  };
}

// ---- The clients ----

interface JsonClient {
  kind: 'json';
  id: string;
  name: string;
  /** The config file, or null on an OS the client doesn't run on. */
  file(m: Machine): string | null;
  /** The client is installed when this folder exists. */
  marker(m: Machine): string | null;
  key: 'mcpServers' | 'servers';
  shape(entry: ServerEntry): Record<string, unknown>;
}

interface CliClient {
  kind: 'cli';
  id: string;
  name: string;
  program: string;
  /** The current framesmith entry, from the client's own config: present, and the same as ours? */
  current(m: Machine, entry: ServerEntry): 'none' | 'same' | 'different';
  add(entry: ServerEntry): string[];
  remove: string[];
  /** A setting the client's CLI cannot write, added to its config after `add`. */
  afterAdd?: { describe(m: Machine): string; apply(m: Machine): string | null };
}

interface SnippetClient {
  kind: 'snippet';
  id: string;
  name: string;
  file(m: Machine): string;
  marker(m: Machine): string;
  snippet(entry: ServerEntry): string;
}

export type Client = JsonClient | CliClient | SnippetClient;

/** Where an app keeps its settings on each OS. */
function appData(m: Machine, ...rel: string[]): string | null {
  if (m.platform === 'darwin') return join(m.home, 'Library', 'Application Support', ...rel);
  if (m.platform === 'win32') return m.env.APPDATA ? join(m.env.APPDATA, ...rel) : null;
  return join(m.env.XDG_CONFIG_HOME || join(m.home, '.config'), ...rel);
}

const plain = (entry: ServerEntry): Record<string, unknown> => ({ ...entry });

function readJson(m: Machine, path: string): Record<string, unknown> | null {
  const text = m.read(path);
  if (text === null) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const sameEntry = (a: unknown, entry: ServerEntry): boolean => {
  if (!a || typeof a !== 'object') return false;
  const o = a as { command?: unknown; args?: unknown; env?: unknown };
  return o.command === entry.command &&
    JSON.stringify(o.args) === JSON.stringify(entry.args) &&
    JSON.stringify(o.env ?? {}) === JSON.stringify(entry.env ?? {});
};

/** Codex waits 10 seconds for a server to start by default. `npx -y framesmith`
 * re-installs framesmith on every start (npx does that for a package named
 * without an exact version): about 6 seconds since the icons ship as data
 * (2.9.0-beta.1), 13 to 16 before. The first start on a machine also
 * downloads framesmith and can take longer than 10, so this is the margin. */
export const CODEX_STARTUP_TIMEOUT_SEC = 60;

const codexConfig = (m: Machine) => join(m.env.CODEX_HOME || join(m.home, '.codex'), 'config.toml');

/** Add startup_timeout_sec to the [mcp_servers.framesmith] table `codex mcp add`
 * just wrote, which has no flag for it. Only that table changes. */
export function setCodexStartupTimeout(m: Machine): string | null {
  const file = codexConfig(m);
  const lines = (m.read(file) ?? '').split('\n');
  const header = lines.findIndex((l) => l.trim() === '[mcp_servers.framesmith]');
  if (header < 0) return `Codex: no [mcp_servers.framesmith] table in ${file}; add startup_timeout_sec = ${CODEX_STARTUP_TIMEOUT_SEC} to it by hand`;

  let end = lines.findIndex((l, i) => i > header && l.trim().startsWith('['));
  if (end < 0) end = lines.length;
  if (lines.slice(header + 1, end).some((l) => /^\s*startup_timeout_sec\s*=/.test(l))) return null;

  lines.splice(header + 1, 0, `startup_timeout_sec = ${CODEX_STARTUP_TIMEOUT_SEC}`);
  try {
    m.write(file, lines.join('\n'));
    return null;
  } catch (err) {
    return `Codex: could not write ${file}: ${(err as Error).message}`;
  }
}

const envFlags = (flag: string, entry: ServerEntry): string[] =>
  Object.entries(entry.env ?? {}).flatMap(([k, v]) => [flag, `${k}=${v}`]);

export const CLIENTS: Client[] = [
  {
    kind: 'cli',
    id: 'claude-code',
    name: 'Claude Code',
    program: 'claude',
    current(m, entry) {
      const dir = m.env.CLAUDE_CONFIG_DIR || m.home;
      const servers = readJson(m, join(dir, '.claude.json'))?.mcpServers as Record<string, unknown> | undefined;
      if (!servers?.framesmith) return 'none';
      return sameEntry(servers.framesmith, entry) ? 'same' : 'different';
    },
    add: (entry) => ['mcp', 'add', 'framesmith', '--scope', 'user', ...envFlags('-e', entry), '--', entry.command, ...entry.args],
    remove: ['mcp', 'remove', 'framesmith', '--scope', 'user'],
  },
  {
    kind: 'cli',
    id: 'codex',
    name: 'Codex',
    program: 'codex',
    current(m) {
      const config = m.read(join(m.env.CODEX_HOME || join(m.home, '.codex'), 'config.toml'));
      // TOML is not parsed here: a present entry is replaced, which is cheap.
      return config && /^\s*\[mcp_servers\.framesmith\]/m.test(config) ? 'different' : 'none';
    },
    add: (entry) => ['mcp', 'add', 'framesmith', ...envFlags('--env', entry), '--', entry.command, ...entry.args],
    remove: ['mcp', 'remove', 'framesmith'],
    afterAdd: {
      describe: (m) => `set startup_timeout_sec = ${CODEX_STARTUP_TIMEOUT_SEC} for framesmith in ${codexConfig(m)}`,
      apply: (m) => setCodexStartupTimeout(m),
    },
  },
  {
    kind: 'json',
    id: 'cursor',
    name: 'Cursor',
    file: (m) => join(m.home, '.cursor', 'mcp.json'),
    marker: (m) => join(m.home, '.cursor'),
    key: 'mcpServers',
    shape: plain,
  },
  {
    kind: 'json',
    id: 'windsurf',
    name: 'Windsurf',
    file: (m) => join(m.home, '.codeium', 'windsurf', 'mcp_config.json'),
    marker: (m) => join(m.home, '.codeium', 'windsurf'),
    key: 'mcpServers',
    shape: plain,
  },
  {
    kind: 'json',
    id: 'vscode',
    name: 'VS Code',
    file: (m) => { const d = appData(m, 'Code', 'User'); return d && join(d, 'mcp.json'); },
    marker: (m) => appData(m, 'Code', 'User'),
    key: 'servers',
    shape: (entry) => ({ type: 'stdio', ...entry }),
  },
  {
    kind: 'json',
    id: 'claude-desktop',
    name: 'Claude Desktop',
    file: (m) => {
      if (m.platform === 'linux') return null;
      const d = appData(m, 'Claude');
      return d && join(d, 'claude_desktop_config.json');
    },
    marker: (m) => (m.platform === 'linux' ? null : appData(m, 'Claude')),
    key: 'mcpServers',
    shape: plain,
  },
  {
    kind: 'json',
    id: 'gemini',
    name: 'Gemini CLI',
    file: (m) => join(m.home, '.gemini', 'settings.json'),
    marker: (m) => join(m.home, '.gemini'),
    key: 'mcpServers',
    shape: plain,
  },
  {
    kind: 'snippet',
    id: 'zed',
    name: 'Zed',
    file: (m) => join(m.env.XDG_CONFIG_HOME || join(m.home, '.config'), 'zed', 'settings.json'),
    marker: (m) => join(m.env.XDG_CONFIG_HOME || join(m.home, '.config'), 'zed'),
    snippet: (entry) => JSON.stringify({ context_servers: { framesmith: { ...entry } } }, null, 2),
  },
];

export const CLIENT_IDS = CLIENTS.map((c) => c.id);

/** Whether framesmith is already in the client's config (read-only, for doctor). */
export function isConfigured(client: Client, m: Machine): boolean {
  if (client.kind === 'cli') return client.current(m, serverEntry()) !== 'none';
  const file = client.file(m);
  if (!file) return false;
  if (client.kind === 'snippet') return /"framesmith"\s*:/.test(m.read(file) ?? '');
  const servers = readJson(m, file)?.[client.key];
  return !!servers && typeof servers === 'object' && 'framesmith' in servers;
}

export function isPresent(client: Client, m: Machine): boolean {
  if (client.kind === 'cli') return !!m.program(client.program);
  const marker = client.marker(m);
  return !!marker && m.exists(marker);
}

/** The snippet to paste by hand, for a client framesmith cannot set up itself. */
export function snippetFor(client: Client, entry: ServerEntry): string {
  if (client.kind === 'snippet') return client.snippet(entry);
  if (client.kind === 'json') return JSON.stringify({ [client.key]: { framesmith: client.shape(entry) } }, null, 2);
  return [client.program, ...client.add(entry)].map(quote).join(' ');
}

// ---- Planning and applying a change ----

/** One client's change, decided before anything is written (so --dry-run can print it). */
export type Change =
  | { client: Client; action: 'write'; file: string; text: string; backup: string | null }
  | { client: Client; action: 'run'; program: string; steps: string[][]; machine: Machine }
  | { client: Client; action: 'skip'; reason: string }
  | { client: Client; action: 'paste'; reason: string; file: string | null; snippet: string };

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Edit the framesmith entry of a JSON config, keeping everything else. */
function planJson(client: JsonClient, m: Machine, entry: ServerEntry, mode: 'install' | 'uninstall'): Change {
  const file = client.file(m);
  if (!file) return { client, action: 'skip', reason: `${client.name} has no config file on this OS` };

  const text = m.read(file);
  const paste = (reason: string): Change => ({ client, action: 'paste', reason, file, snippet: snippetFor(client, entry) });
  let root: Record<string, unknown> = {};
  if (text !== null && text.trim() !== '') {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch {
      return mode === 'install'
        ? paste(`${file} is not strict JSON (comments or trailing commas?), so framesmith left it untouched`)
        : { client, action: 'skip', reason: `${file} is not strict JSON, so framesmith left it untouched; remove the framesmith entry by hand` };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return paste(`${file} does not hold a JSON object`);
    root = parsed as Record<string, unknown>;
  }

  const servers = root[client.key];
  if (servers !== undefined && (typeof servers !== 'object' || servers === null || Array.isArray(servers))) {
    return paste(`"${client.key}" in ${file} is not an object`);
  }
  const current = (servers ?? {}) as Record<string, unknown>;

  if (mode === 'uninstall') {
    if (!('framesmith' in current)) return { client, action: 'skip', reason: 'framesmith is not set up there' };
    const { framesmith: _gone, ...rest } = current;
    return write(client, m, file, text, { ...root, [client.key]: rest });
  }

  const shaped = client.shape(entry);
  if (JSON.stringify(current.framesmith) === JSON.stringify(shaped)) {
    return { client, action: 'skip', reason: 'already set up' };
  }
  return write(client, m, file, text, { ...root, [client.key]: { ...current, framesmith: shaped } });
}

function write(client: Client, m: Machine, file: string, before: string | null, root: Record<string, unknown>): Change {
  return {
    client,
    action: 'write',
    file,
    text: `${JSON.stringify(root, null, 2)}\n`,
    backup: before === null ? null : `${file}.framesmith-backup-${stamp(m.now())}`,
  };
}

export function planChange(client: Client, m: Machine, entry: ServerEntry, mode: 'install' | 'uninstall'): Change {
  if (!isPresent(client, m)) {
    if (mode === 'uninstall') return { client, action: 'skip', reason: 'not found on this machine' };
    const file = client.kind === 'cli' ? null : client.file(m);
    return { client, action: 'paste', reason: `${client.name} was not found on this machine`, file, snippet: snippetFor(client, entry) };
  }

  if (client.kind === 'json') return planJson(client, m, entry, mode);

  if (client.kind === 'snippet') {
    if (mode === 'uninstall') return { client, action: 'skip', reason: `remove the framesmith entry from ${client.file(m)} by hand` };
    return { client, action: 'paste', reason: `${client.name}'s settings allow comments, so framesmith does not edit them`, file: client.file(m), snippet: client.snippet(entry) };
  }

  const program = m.program(client.program)!;
  const state = client.current(m, entry);
  if (mode === 'uninstall') {
    return state === 'none'
      ? { client, action: 'skip', reason: 'framesmith is not set up there' }
      : { client, action: 'run', program, steps: [client.remove], machine: m };
  }
  if (state === 'same') return { client, action: 'skip', reason: 'already set up' };
  return { client, action: 'run', program, steps: state === 'none' ? [client.add(entry)] : [client.remove, client.add(entry)], machine: m };
}

/** A change as a line or two to print. */
export function describe(change: Change): string {
  const name = change.client.name;
  switch (change.action) {
    case 'write': return `${name}: write ${change.file}${change.backup ? ` (backup: ${change.backup})` : ' (new file)'}`;
    case 'run': {
      const client = change.client as CliClient;
      const runs = change.steps.map((s) => `${name}: run ${[client.program, ...s].map(quote).join(' ')}`);
      const adds = change.steps.some((s) => s !== client.remove);
      return [...runs, ...(client.afterAdd && adds ? [`${name}: ${client.afterAdd.describe(change.machine)}`] : [])].join('\n');
    }
    case 'skip': return `${name}: ${change.reason}`;
    case 'paste': return `${name}: ${change.reason}. Paste this${change.file ? ` into ${change.file}` : ''}:\n${indent(change.snippet)}`;
  }
}

const quote = (arg: string) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg);

const indent = (text: string) => text.split('\n').map((l) => `    ${l}`).join('\n');

/** Apply a change. Returns a problem to report, or null. */
export function applyChange(change: Change, m: Machine): string | null {
  if (change.action === 'write') {
    try {
      if (change.backup) m.copy(change.file, change.backup);
      m.write(change.file, change.text);
      return null;
    } catch (err) {
      return `${change.client.name}: could not write ${change.file}: ${(err as Error).message}`;
    }
  }
  if (change.action === 'run') {
    for (const step of change.steps) {
      const r = m.run(change.program, step);
      const removing = step === (change.client as CliClient).remove;
      // Removing an entry another scope holds can fail harmlessly; adding cannot.
      if (r.status !== 0 && !removing) {
        return `${change.client.name}: \`${[(change.client as CliClient).program, ...step].join(' ')}\` failed: ${r.output || `exit ${r.status}`}`;
      }
    }
    const after = (change.client as CliClient).afterAdd;
    const added = change.steps.some((s) => s !== (change.client as CliClient).remove);
    if (after && added) return after.apply(m);
  }
  return null;
}

// ---- update ----

/** The npx cache folders holding a copy of framesmith. Each `_npx/<hash>` is one
 * cached package set; removing it makes the next `npx -y framesmith` fetch the latest. */
export function npxCopies(m: Machine): { dir: string; version: string }[] {
  const cache = m.env.npm_config_cache ||
    (m.platform === 'win32' && m.env.LOCALAPPDATA ? join(m.env.LOCALAPPDATA, 'npm-cache') : join(m.home, '.npm'));
  const root = join(cache, '_npx');
  return m.list(root).flatMap((hash) => {
    const pkg = readJson(m, join(root, hash, 'node_modules', 'framesmith', 'package.json'));
    return pkg ? [{ dir: join(root, hash), version: String(pkg.version ?? '?') }] : [];
  });
}
