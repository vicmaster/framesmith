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

const home = mkdtempSync(join(tmpdir(), 'fsverify-doctor-'));
const help = spawnSync(process.execPath, [SERVER, 'help'], { cwd: home, env: { PATH: process.env.PATH, HOME: process.env.HOME, FRAMESMITH_HOME: home }, encoding: 'utf8', timeout: 30_000 });
check('framesmith help exits 0 with its usage', help.status === 0 && help.stdout.includes('framesmith gate checks'), `exit ${help.status}`);
check('help wrote nothing to its FRAMESMITH_HOME', readdirSync(home).length === 0, readdirSync(home).join(','));
rmSync(home, { recursive: true, force: true });

console.log(ok ? '\nDOCTOR OK' : '\nDOCTOR FAILED');
process.exit(ok ? 0 : 1);
