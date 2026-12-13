// Phase 37 slice B: `framesmith install` / `uninstall` / `update` / `doctor`
// against a fake machine (files in memory, fake programs), so no real client
// config is ever read or written. Covers every client in the table, the rule
// that a config file is never damaged (other servers kept, a backup made, a file
// with comments left alone with a snippet printed), the browser written into
// each entry, the flags, and the prompt.
//
// Usage: npx tsx test/unit/test-install.ts

import { join } from 'node:path';
import { CLAUDE_PLUGIN_INSTALL, CLIENTS, CLIENT_IDS, isConfigured, npxCopies, planChange, serverEntry, type Machine } from '../../src/install.js';
import { FIRST_ASK, runSetup, type RenderCheck, type SetupDeps } from '../../src/setup.js';
import type { Place } from '../../src/browser.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

const HOME = '/home/u';
const CHROME = '/opt/google/chrome/chrome';

interface Fake extends Machine {
  files: Map<string, string>;
  dirs: Set<string>;
  runs: { program: string; args: string[] }[];
  removed: string[];
}

/** A Linux machine with these files and folders, and these programs on PATH. */
function machine(opts: { files?: Record<string, string>; dirs?: string[]; programs?: string[]; failRun?: boolean; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv } = {}): Fake {
  const files = new Map(Object.entries(opts.files ?? {}));
  const dirs = new Set(opts.dirs ?? []);
  const programs = new Set(opts.programs ?? []);
  const m: Fake = {
    files, dirs, runs: [], removed: [],
    home: HOME,
    platform: opts.platform ?? 'linux',
    env: opts.env ?? {},
    exists: (p) => files.has(p) || dirs.has(p),
    read: (p) => files.get(p) ?? null,
    write: (p, t) => { files.set(p, t); },
    copy: (a, b) => { files.set(b, files.get(a) ?? ''); },
    remove: (p) => { m.removed.push(p); for (const k of [...files.keys()]) if (k.startsWith(p)) files.delete(k); },
    list: (d) => [...new Set([...files.keys(), ...dirs].filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1).split('/')[0]))],
    program: (n) => (programs.has(n) ? `/usr/bin/${n}` : undefined),
    run: (program, args) => { m.runs.push({ program, args }); return { status: opts.failRun ? 1 : 0, output: opts.failRun ? 'boom' : '' }; },
    now: () => new Date(2026, 11, 13, 9, 5, 7),
  };
  return m;
}

function deps(m: Machine, opts: { browser?: Place | null; render?: RenderCheck; interactive?: boolean; answer?: string } = {}) {
  const out: string[] = [];
  const renders: (string | undefined)[] = [];
  const d: SetupDeps = {
    machine: m,
    io: { out: (l) => out.push(l), interactive: opts.interactive ?? false, ask: async (q) => { out.push(q); return opts.answer ?? ''; } },
    browser: async () => (opts.browser === undefined ? { label: 'Google Chrome', path: CHROME } : opts.browser),
    render: async (p) => { renders.push(p); return opts.render ?? { ok: true, seconds: 2 }; },
    nodeVersion: '22.12.0',
  };
  return { d, out, renders, text: () => out.join('\n') };
}

const CURSOR = join(HOME, '.cursor', 'mcp.json');
const json = (m: Fake, p: string) => JSON.parse(m.files.get(p) ?? 'null');

// --- JSON clients keep what is there ---
{
  const other = { mcpServers: { github: { command: 'gh-mcp' } }, theme: 'dark' };
  const m = machine({ dirs: [join(HOME, '.cursor')], files: { [CURSOR]: JSON.stringify(other) } });
  const { d, text } = deps(m);
  const code = await runSetup('install', ['--client', 'cursor'], d);
  const after = json(m, CURSOR);
  check('install exits 0 and says Ready', code === 0 && text().includes('Ready.'), text());
  check('Cursor: framesmith added', after.mcpServers.framesmith?.command === 'npx' && JSON.stringify(after.mcpServers.framesmith.args) === '["-y","framesmith"]');
  check('…other servers and settings kept', after.mcpServers.github?.command === 'gh-mcp' && after.theme === 'dark');
  check('…the browser written as FRAMESMITH_CHROME_PATH', after.mcpServers.framesmith.env?.FRAMESMITH_CHROME_PATH === CHROME);
  const backup = `${CURSOR}.framesmith-backup-20261213-090507`;
  check('…a backup of the old file made first', m.files.get(backup) === JSON.stringify(other));
  check('…tells the user what to restart and what to ask', text().includes('Restart Cursor') && text().includes(FIRST_ASK));

  const again = deps(m);
  await runSetup('install', ['--client', 'cursor'], again.d);
  check('a second install changes nothing', again.text().includes('Cursor: already set up') && [...m.files.keys()].filter((k) => k.includes('backup')).length === 1);
}
{
  const withComments = '{\n  // my servers\n  "mcpServers": {}\n}\n';
  const m = machine({ dirs: [join(HOME, '.cursor')], files: { [CURSOR]: withComments } });
  const { d, text } = deps(m);
  const code = await runSetup('install', ['--client', 'cursor'], d);
  check('a file that is not strict JSON is left untouched', m.files.get(CURSOR) === withComments && ![...m.files.keys()].some((k) => k.includes('backup')));
  check('…and the snippet to paste is printed', text().includes('not strict JSON') && text().includes('"framesmith"') && text().includes(CURSOR));
  check('…and install does not claim it worked', code === 1 && !text().includes('Ready.'), text());
}
{
  const m = machine({ dirs: [join(HOME, '.cursor')] });
  const { d } = deps(m);
  await runSetup('install', ['--client', 'cursor'], d);
  check('a missing config file is created', json(m, CURSOR)?.mcpServers?.framesmith?.command === 'npx' && ![...m.files.keys()].some((k) => k.includes('backup')));
}

// --- Every client's shape and place ---
{
  const vscode = join(HOME, '.config', 'Code', 'User');
  const m = machine({ dirs: [vscode, join(HOME, '.codeium', 'windsurf'), join(HOME, '.gemini')] });
  const { d } = deps(m);
  await runSetup('install', ['--client', 'vscode', '--client', 'windsurf', '--client', 'gemini'], d);
  const v = json(m, join(vscode, 'mcp.json'));
  check('VS Code: "servers" with type stdio', v?.servers?.framesmith?.type === 'stdio' && v.servers.framesmith.command === 'npx');
  check('Windsurf: mcp_config.json', json(m, join(HOME, '.codeium', 'windsurf', 'mcp_config.json'))?.mcpServers?.framesmith?.command === 'npx');
  check('Gemini CLI: settings.json', json(m, join(HOME, '.gemini', 'settings.json'))?.mcpServers?.framesmith?.command === 'npx');

  const mac = machine({ platform: 'darwin', dirs: [join(HOME, 'Library', 'Application Support', 'Claude')] });
  const desktop = CLIENTS.find((c) => c.id === 'claude-desktop')!;
  const change = planChange(desktop, mac, serverEntry(), 'install');
  check('Claude Desktop (macOS): claude_desktop_config.json under Application Support',
    change.action === 'write' && change.file === join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'));
  check('Claude Desktop has no config on Linux', planChange(desktop, machine(), serverEntry(), 'install').action === 'paste');

  const win = machine({ platform: 'win32', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, dirs: [join('C:\\Users\\u\\AppData\\Roaming', 'Code', 'User')] });
  const vs = planChange(CLIENTS.find((c) => c.id === 'vscode')!, win, serverEntry(), 'install');
  check('VS Code (Windows): under %APPDATA%', vs.action === 'write' && vs.file.startsWith('C:\\Users\\u\\AppData\\Roaming'));
}

// --- Clients with their own CLI ---
{
  const m = machine({ programs: ['claude', 'codex'] });
  const { d, text } = deps(m);
  await runSetup('install', ['--client', 'claude-code', '--client', 'codex'], d);
  check('Claude Code users are offered the plugin as the other way in', text().includes(CLAUDE_PLUGIN_INSTALL) && text().includes('not both'));
  const claude = m.runs.find((r) => r.program === '/usr/bin/claude')?.args.join(' ');
  check('Claude Code: claude mcp add --scope user with the browser and the command',
    claude === `mcp add framesmith --scope user -e FRAMESMITH_CHROME_PATH=${CHROME} -- npx -y framesmith`, claude);
  const codex = m.runs.find((r) => r.program === '/usr/bin/codex')?.args.join(' ');
  check('Codex: codex mcp add', codex === `mcp add framesmith --env FRAMESMITH_CHROME_PATH=${CHROME} -- npx -y framesmith`, codex);
}
{
  const claudeJson = join(HOME, '.claude.json');
  const old = { mcpServers: { framesmith: { type: 'stdio', command: 'node', args: ['/old/dist/index.js'], env: {} } } };
  const m = machine({ programs: ['claude'], files: { [claudeJson]: JSON.stringify(old) } });
  const { d } = deps(m);
  await runSetup('install', ['--client', 'claude-code'], d);
  check('Claude Code: an existing different entry is removed, then added',
    m.runs.length === 2 && m.runs[0].args.join(' ') === 'mcp remove framesmith --scope user' && m.runs[1].args[1] === 'add');

  const same = { mcpServers: { framesmith: { type: 'stdio', command: 'npx', args: ['-y', 'framesmith'], env: { FRAMESMITH_CHROME_PATH: CHROME } } } };
  const m2 = machine({ programs: ['claude'], files: { [claudeJson]: JSON.stringify(same) } });
  const r2 = deps(m2);
  await runSetup('install', ['--client', 'claude-code'], r2.d);
  check('Claude Code: the same entry is left alone', m2.runs.length === 0 && r2.text().includes('already set up'));
}
{
  const m = machine({ programs: ['claude'], failRun: true });
  const { d, text } = deps(m);
  const code = await runSetup('install', ['--client', 'claude-code'], d);
  check('a client CLI that fails is reported, with its output', code === 1 && text().includes('failed: boom'), text());
}

// --- Codex's startup timeout ---
{
  const config = join(HOME, '.codex', 'config.toml');
  // What `codex mcp add` writes (the fake codex writes nothing, so the file is seeded).
  const written = 'model = "o3"\n\n[mcp_servers.framesmith]\ncommand = "npx"\nargs = ["-y", "framesmith"]\n\n[mcp_servers.framesmith.env]\nFRAMESMITH_CHROME_PATH = "/x"\n\n[mcp_servers.other]\ncommand = "other"\n';
  const m = machine({ programs: ['codex'], files: { [config]: written } });
  const { d, text } = deps(m);
  await runSetup('install', ['--client', 'codex'], d);
  const after = m.files.get(config) ?? '';
  check('Codex: startup_timeout_sec = 60 is added to the framesmith table, right under its header',
    after.includes('[mcp_servers.framesmith]\nstartup_timeout_sec = 60\ncommand = "npx"'), after);
  check('…and nothing else in the file changes', after.replace('startup_timeout_sec = 60\n', '') === written);
  check('…and install says so', text().includes('set startup_timeout_sec = 60 for framesmith'));

  const again = machine({ programs: ['codex'], files: { [config]: after } });
  await runSetup('install', ['--client', 'codex'], deps(again).d);
  check('…once: a second install does not add it twice', (again.files.get(config) ?? '').split('startup_timeout_sec').length === 2);

  const missing = machine({ programs: ['codex'] });
  const r = deps(missing);
  const code = await runSetup('install', ['--client', 'codex'], r.d);
  check('…when the table is not there, the problem is reported with the fix', code === 1 && r.text().includes('add startup_timeout_sec = 60 to it by hand'), r.text());

  const un = machine({ programs: ['codex'], files: { [config]: written } });
  const u = deps(un);
  await runSetup('uninstall', ['--client', 'codex'], u.d);
  check('uninstall does not mention the timeout', !u.text().includes('startup_timeout_sec'));
}

// --- Not found, and snippet-only clients ---
{
  const m = machine();
  const { d, text } = deps(m);
  const code = await runSetup('install', ['--client', 'windsurf'], d);
  check('a named client not on this machine gets the snippet, nothing written', m.files.size === 0 && text().includes('Windsurf was not found') && text().includes('mcp_config.json'));
  check('…and exit 1', code === 1);

  const zed = machine({ dirs: [join(HOME, '.config', 'zed')] });
  const z = deps(zed);
  await runSetup('install', ['--client', 'zed'], z.d);
  check('Zed: never edited, the context_servers snippet printed', zed.files.size === 0 && z.text().includes('context_servers') && z.text().includes(join(HOME, '.config', 'zed', 'settings.json')));
}

// --- The browser ---
{
  const m = machine({ dirs: [join(HOME, '.cursor')] });
  const { d, renders } = deps(m, { browser: { label: 'Puppeteer\'s cache', path: '/home/u/.cache/puppeteer/chrome', cache: true } });
  await runSetup('install', ['--client', 'cursor'], d);
  check('a browser found in a cache is not pinned in the config', !json(m, CURSOR).mcpServers.framesmith.env && renders[0] === undefined);

  const n = machine({ dirs: [join(HOME, '.cursor')] });
  const none = deps(n, { browser: null });
  await runSetup('install', ['--client', 'cursor'], none.d);
  check('no browser: none pinned, and it says the check will find or download one', !json(n, CURSOR).mcpServers.framesmith.env && none.text().includes('downloads Chrome once'));
}

// --- The check at the end ---
{
  const m = machine({ dirs: [join(HOME, '.cursor')] });
  const { d, text, renders } = deps(m, { render: { ok: false, problem: 'Failed to launch Chrome for rendering: no browser found.' } });
  const code = await runSetup('install', ['--client', 'cursor'], d);
  check('install renders with the pinned browser', renders[0] === CHROME);
  check('a failed render is reported with its problem, exit 1', code === 1 && text().includes('a test render failed') && text().includes('no browser found') && !text().includes('Ready.'));
}

// --- Flags and the prompt ---
{
  const m = machine({ dirs: [join(HOME, '.cursor'), join(HOME, '.gemini')] });
  const { d, text } = deps(m);
  const code = await runSetup('install', [], d);
  check('without a terminal it never prompts: needs --client or --yes', code === 2 && text().includes('pass --client <name> or --yes') && m.files.size === 0);

  const dry = deps(m);
  const dryCode = await runSetup('install', ['--yes', '--dry-run'], dry.d);
  check('--dry-run prints every change and writes nothing', dryCode === 0 && m.files.size === 0 && dry.text().includes('Cursor: write') && dry.text().includes('Gemini CLI: write') && dry.text().includes('Dry run'));

  const yes = deps(m);
  await runSetup('install', ['--yes'], yes.d);
  check('--yes sets up every client found', !!json(m, CURSOR) && !!json(m, join(HOME, '.gemini', 'settings.json')));

  const bad = deps(machine());
  check('an unknown client is an error naming the known ones',
    await runSetup('install', ['--client', 'notepad'], bad.d) === 2 && bad.text().includes(CLIENT_IDS.join(', ')));
}
{
  const m = machine({ dirs: [join(HOME, '.cursor'), join(HOME, '.gemini')] });
  const { d, text } = deps(m, { interactive: true, answer: '2' });
  await runSetup('install', [], d);
  check('in a terminal it lists the clients found and asks', text().includes('1. Cursor') && text().includes('2. Gemini CLI'));
  check('…and sets up only the one picked', !json(m, CURSOR) && !!json(m, join(HOME, '.gemini', 'settings.json')));
}

// --- uninstall ---
{
  const m = machine({
    dirs: [join(HOME, '.cursor')],
    programs: ['claude'],
    files: {
      [CURSOR]: JSON.stringify({ mcpServers: { framesmith: { command: 'npx' }, github: { command: 'gh' } } }),
      [join(HOME, '.claude.json')]: JSON.stringify({ mcpServers: { framesmith: { command: 'npx', args: ['-y', 'framesmith'] } } }),
    },
  });
  const { d } = deps(m);
  const code = await runSetup('uninstall', ['--yes'], d);
  const after = json(m, CURSOR);
  check('uninstall removes only the framesmith entry', code === 0 && !after.mcpServers.framesmith && after.mcpServers.github?.command === 'gh');
  check('…runs claude mcp remove', m.runs.some((r) => r.args.join(' ') === 'mcp remove framesmith --scope user'));
  check('…and backs the file up', [...m.files.keys()].some((k) => k.startsWith(`${CURSOR}.framesmith-backup`)));
  check('after it, the clients read as not set up', !isConfigured(CLIENTS.find((c) => c.id === 'cursor')!, m));
}

// --- update ---
{
  const cache = join(HOME, '.npm', '_npx');
  const m = machine({
    files: {
      [join(cache, 'aaa', 'node_modules', 'framesmith', 'package.json')]: '{"version":"2.7.0"}',
      [join(cache, 'bbb', 'node_modules', 'other', 'package.json')]: '{"version":"1.0.0"}',
    },
  });
  check('finds framesmith in the npx cache, and only it', JSON.stringify(npxCopies(m)) === JSON.stringify([{ dir: join(cache, 'aaa'), version: '2.7.0' }]));
  const dry = deps(m);
  await runSetup('update', ['--dry-run'], dry.d);
  check('update --dry-run removes nothing', m.removed.length === 0 && dry.text().includes('framesmith 2.7.0'));
  const { d, text } = deps(m);
  await runSetup('update', [], d);
  check('update removes that cache folder and says to restart', JSON.stringify(m.removed) === JSON.stringify([join(cache, 'aaa')]) && text().includes('Restart your MCP clients'));

  const env = machine({ env: { npm_config_cache: '/custom/cache' }, files: { '/custom/cache/_npx/c/node_modules/framesmith/package.json': '{"version":"2.8.0"}' } });
  check('honours npm_config_cache (npx sets it)', npxCopies(env)[0]?.dir === '/custom/cache/_npx/c');
}

// --- doctor ---
{
  const m = machine({ dirs: [join(HOME, '.cursor')], files: { [CURSOR]: JSON.stringify({ mcpServers: { framesmith: {} } }) }, programs: ['codex'] });
  const { d, text } = deps(m);
  const code = await runSetup('doctor', [], d);
  check('doctor: Ready with the first ask when all is well', code === 0 && text().includes('Render: ok') && text().includes(`Ready. Ask your agent: "${FIRST_ASK}"`), text());
  check('…and lists each client found and whether framesmith is set up',
    text().includes('Cursor: framesmith is set up') && text().includes('Codex: found, framesmith not set up'));

  const old = deps(m);
  old.d.nodeVersion = '20.11.0';
  check('doctor: Node too old is a problem with its fix', await runSetup('doctor', [], old.d) === 1 && old.text().includes('needs Node 22.12'));

  const broken = deps(m, { render: { ok: false, problem: 'Failed to launch Chrome for rendering.' } });
  check('doctor: a failed render is a problem', await runSetup('doctor', [], broken.d) === 1 && broken.text().includes('- Failed to launch Chrome'));
}

console.log(allPass ? '\nAll install checks passed.' : '\nSome install checks FAILED.');
process.exit(allPass ? 0 : 1);
