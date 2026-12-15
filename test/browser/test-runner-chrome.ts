// A test the runner kills takes its Chrome with it. Puppeteer starts Chrome in
// its own process group, so killing the test's group left it running for days,
// its profile folder already deleted. This runs the real runner over a temp root
// whose one test starts a Chrome and hangs, once into the timeout and once
// interrupted, and checks that Chrome is gone.
//
// Usage: npx tsx test/browser/test-runner-chrome.ts

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const dir = mkdtempSync(join(tmpdir(), 'framesmith-runner-chrome-'));
const pidFile = join(dir, 'chrome.pid');
mkdirSync(join(dir, 'browser'));
writeFileSync(join(dir, 'browser/test-hang-chrome.ts'), [
  "import { writeFileSync } from 'node:fs';",
  `import { launchChrome } from ${JSON.stringify(pathToFileURL(resolve('src/browser.ts')).href)};`,
  "launchChrome({ args: ['--no-sandbox'] }).then((b) => {",
  `  writeFileSync(${JSON.stringify(pidFile)}, String(b.process()!.pid));`,
  '  setInterval(() => {}, 1_000);',
  '});',
].join('\n'));

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(done: () => boolean, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (done()) return true;
    await new Promise((next) => setTimeout(next, 50));
  }
  return done();
}

async function expectChromeGone(what: string, timeoutMs: number, interrupt: boolean) {
  rmSync(pidFile, { force: true });
  const tsx = pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href;
  const runner = spawn(process.execPath, ['--import', tsx, resolve('scripts/run-tests.ts'), '--full', '--root', dir], {
    env: { ...process.env, FRAMESMITH_TEST_TIMEOUT_MS: String(timeoutMs), FRAMESMITH_TEST_JOBS: '1' },
    stdio: 'ignore',
  });
  const ended = new Promise<void>((done) => runner.once('close', () => done()));

  const started = await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf-8') !== '', 60_000);
  check(`${what}: the test started a Chrome`, started);
  if (interrupt) runner.kill('SIGTERM');
  await ended;
  if (!started) return;

  const chrome = Number(readFileSync(pidFile, 'utf-8'));
  const gone = await until(() => !alive(chrome), 5_000);
  check(`${what}: that Chrome is gone`, gone, gone ? undefined : `pid ${chrome}`);
  if (!gone) process.kill(chrome, 'SIGKILL');
}

await expectChromeGone('timed out', 15_000, false);
await expectChromeGone('interrupted', 60_000, true);

process.exit(allPass ? 0 : 1);
