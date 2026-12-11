// scripts/run-tests.ts retries, once and alone, a test that timed out while
// others ran beside it: under parallel load a browser test now and then stops
// making progress until the timeout kills it, then passes in seconds on its
// own. This runs the real runner over a temp root with three tests and a 3s
// timeout: one that hangs on its first run only, one that always hangs, and
// one that fails outright.
//
// Usage: npx tsx test/unit/test-runner-retry.ts

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

function fixtures(): string {
  const dir = mkdtempSync(join(tmpdir(), 'framesmith-runner-retry-'));
  mkdirSync(join(dir, 'unit'));
  // Hangs the first time it runs, passes after (the marker sits beside the test).
  writeFileSync(join(dir, 'unit/test-flaky.ts'), [
    "import { existsSync, writeFileSync } from 'node:fs';",
    "const marker = process.argv[1] + '.ran';",
    "if (!existsSync(marker)) { writeFileSync(marker, ''); setInterval(() => {}, 1_000); }",
    "else console.log('PASS  flaky');",
  ].join('\n'));
  writeFileSync(join(dir, 'unit/test-stuck.ts'), 'setInterval(() => {}, 1_000);\n');
  // Fails outright, counting its runs.
  writeFileSync(join(dir, 'unit/test-broken.ts'), [
    "import { appendFileSync } from 'node:fs';",
    "appendFileSync(process.argv[1] + '.runs', 'x');",
    "console.log('FAIL  broken'); process.exit(1);",
  ].join('\n'));
  return dir;
}

async function runRunner(dir: string, jobs: string): Promise<string> {
  const runner = spawn(resolve('node_modules/.bin/tsx'), [resolve('scripts/run-tests.ts'), '--root', dir], {
    env: { ...process.env, FRAMESMITH_TEST_TIMEOUT_MS: '3000', FRAMESMITH_TEST_JOBS: jobs },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  runner.stdout.on('data', (d) => { out += d; });
  runner.stderr.on('data', (d) => { out += d; });
  await new Promise<void>((done) => {
    const guard = setTimeout(() => { runner.kill('SIGKILL'); done(); }, 60_000);
    runner.on('close', () => { clearTimeout(guard); done(); });
  });
  return out;
}

{
  const dir = fixtures();
  const out = await runRunner(dir, '2');
  check('tests that timed out in parallel are retried', /Retrying 2 test\(s\) that timed out under parallel load/.test(out));
  check('a test that passes on its retry counts as passed', /ok {4}unit\/test-flaky\.ts .*\(on retry\)/.test(out) && /1\/3 passed/.test(out));
  check('...and is listed, so the flake stays visible', /passed on retry after timing out under parallel load: unit\/test-flaky\.ts/.test(out));
  check('a test that times out again fails', /FAIL {2}unit\/test-stuck\.ts {2}timed out after 3s/.test(out) && /2 failing/.test(out));
  const runs = readFileSync(join(dir, 'unit/test-broken.ts.runs'), 'utf-8').length;
  check('an ordinary failure is never retried', runs === 1 && /FAIL {2}unit\/test-broken\.ts/.test(out), `${runs} runs`);
}
{
  const dir = fixtures();
  const out = await runRunner(dir, '1');
  check('one test at a time, nothing is retried', !/Retrying/.test(out) && /FAIL {2}unit\/test-flaky\.ts {2}timed out/.test(out) && existsSync(join(dir, 'unit/test-flaky.ts.ran')));
}

console.log(allPass ? '\nAll runner-retry checks passed.' : '\nSOME CHECKS FAILED');
process.exit(allPass ? 0 : 1);
