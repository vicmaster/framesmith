// Doctor: says the copy is worth driving, without changing anything a journey reads.
// Checks Node >= 22.12, the built entry points, a launchable Chrome path, and that the built
// CLI answers `help` (run against a throwaway FRAMESMITH_HOME that must stay empty).
// Exit 0 = ready, 1 = not ready.

import { accessSync, constants, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, SERVER, VIEWER } from './lib.mjs';

let ok = true;
const check = (label, pass, detail = '') => { ok &&= !!pass; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`); };

const [major, minor] = process.versions.node.split('.').map(Number);
check('Node >= 22.12', major > 22 || (major === 22 && minor >= 12), process.version);
check('dist/index.js and dist/viewer-standalone.js are built', existsSync(SERVER) && existsSync(VIEWER), ROOT);
check('MCP SDK client is installed', existsSync(join(ROOT, 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js')));

const chrome = process.env.FRAMESMITH_CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH;
let chromeOk = false;
try { if (chrome) { accessSync(chrome, constants.X_OK); chromeOk = true; } } catch {}
check('FRAMESMITH_CHROME_PATH names an executable Chrome', chromeOk, chrome ?? 'unset');

const home = mkdtempSync(join(process.env.VERIFY_RUNS || tmpdir(), 'fsverify-doctor-'));
const help = spawnSync(process.execPath, [SERVER, 'help'], { cwd: home, env: { PATH: process.env.PATH, HOME: home, FRAMESMITH_HOME: home }, encoding: 'utf8', timeout: 30_000 });
const missing = ['verify', 'check-drift', 'bind'].filter((c) => !help.stdout?.includes(`framesmith ${c} `));
check('framesmith help exits 0 and lists the commands the journeys drive', help.status === 0 && missing.length === 0, `exit ${help.status}${missing.length ? `, missing: ${missing.join(', ')}` : ''}`);
check('help wrote nothing to its FRAMESMITH_HOME', readdirSync(home).length === 0, readdirSync(home).join(','));
rmSync(home, { recursive: true, force: true });

console.log(ok ? '\nDOCTOR OK' : '\nDOCTOR FAILED');
process.exit(ok ? 0 : 1);
