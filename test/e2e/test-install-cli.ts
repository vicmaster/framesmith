// Phase 37 slice B through the real bin entry: `framesmith install` with a temp
// HOME and a fake `claude` on a PATH of its own, so no real client config is
// touched. Install sets up Claude Code (through its CLI) and Cursor (its JSON
// file), then proves it by starting the server and rendering a canvas (real
// Chrome). Then `doctor` and `uninstall` on the same machine.
//
// Usage: npx tsx test/e2e/test-install-cli.ts   (needs Chrome)

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fakeRuns, installFake, nodeOnlyPath } from '../fake-cli.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

const box = mkdtempSync(join(tmpdir(), 'framesmith-install-cli-'));
const home = join(box, 'home');
const bin = join(box, 'bin');
const log = join(box, 'runs.log');
// The fake CLI reads every file in its working folder, so it runs from an empty one.
const cwd = join(box, 'cwd');
mkdirSync(cwd);
mkdirSync(join(home, '.cursor'), { recursive: true });
writeFileSync(join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { github: { command: 'gh-mcp' } } }));
installFake(bin, 'claude');

const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(FRAMESMITH_|CANVAS_MCP_|CODEX_HOME|CLAUDE_CONFIG_DIR|XDG_CONFIG_HOME)/.test(k)) env[k] = v;
Object.assign(env, { HOME: home, USERPROFILE: home, PATH: `${bin}:${nodeOnlyPath(join(box, 'node'))}`, FAKE_CLI_LOG: log });

const run = (...args: string[]) => {
  const r = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), resolve('src/index.ts'), ...args], { cwd, env, encoding: 'utf-8', timeout: 170_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};

const install = run('install', '--client', 'claude-code', '--client', 'cursor', '--yes');
check('install exits 0 and says Ready', install.code === 0 && install.out.includes('Ready.'), install.out);
const claude = fakeRuns(log).find((r) => r.name === 'claude');
check('…ran claude mcp add --scope user … -- npx -y framesmith',
  !!claude && claude.args.slice(0, 5).join(' ') === 'mcp add framesmith --scope user' && claude.args.slice(-3).join(' ') === 'npx -y framesmith', JSON.stringify(claude?.args));
const cursor = JSON.parse(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf-8'));
check('…wrote Cursor\'s config, keeping its other server', cursor.mcpServers.framesmith?.command === 'npx' && cursor.mcpServers.github?.command === 'gh-mcp');
check('…with the browser it found', typeof cursor.mcpServers.framesmith.env?.FRAMESMITH_CHROME_PATH === 'string', JSON.stringify(cursor.mcpServers.framesmith));
check('…after a real render', /A test render took [\d.]+s/.test(install.out), install.out);

const doctor = run('doctor');
check('doctor exits 0 and reports Cursor set up', doctor.code === 0 && doctor.out.includes('Cursor: framesmith is set up') && doctor.out.includes('Render: ok'), doctor.out);

const uninstall = run('uninstall', '--client', 'cursor', '--yes');
const after = JSON.parse(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf-8'));
check('uninstall removes only framesmith', uninstall.code === 0 && !after.mcpServers.framesmith && after.mcpServers.github?.command === 'gh-mcp', uninstall.out);

const help = run('help');
check('help lists the setup commands', help.code === 0 && help.out.includes('framesmith install') && help.out.includes('framesmith doctor'));

console.log(allPass ? '\nAll install-cli checks passed.' : '\nSome install-cli checks FAILED.');
process.exit(allPass ? 0 : 1);
