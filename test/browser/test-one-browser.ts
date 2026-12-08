// However many renders start at once, framesmith runs one Chrome: a second one
// launched before the first was ready was never closed, and outlived the server.
//
// Usage: npx tsx test/browser/test-one-browser.ts

import '../env.js';
import { execFileSync } from 'node:child_process';
import { shutdown, withPage } from '../../src/screenshot.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra && !cond ? ` — ${extra}` : ''}`);
}

/** The Chromes this process started (their helpers are children of those). */
const chromes = (): number[] => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf-8' }).split('\n')
  .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
  .filter((m) => m && Number(m[2]) === process.pid && m[3].includes('--remote-debugging'))
  .map((m) => Number(m![1]));
const title = (n: number) => withPage(async (page) => { await page.setContent(`<title>${n}</title>`); return page.title(); });
const gone = async (pids: number[]) => {
  for (let i = 0; i < 100; i++) {
    if (!pids.some((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } })) return true;
    await new Promise((done) => setTimeout(done, 50));
  }
  return false;
};

const together = await Promise.all([1, 2, 3, 4, 5, 6].map(title));
const first = chromes();
check('six at once: each gets its own page', together.join() === '1,2,3,4,5,6', together.join());
check('six at once: one Chrome', first.length === 1, `${first.length} Chromes`);
await title(7);
check('a later one uses the same Chrome', chromes().join() === first.join());
await shutdown();
check('shutting down leaves none', await gone(first) && chromes().length === 0, chromes().join());

// A Chrome that died is replaced, once, and one that cannot start is tried again.
await title(8);
const [victim] = chromes();
process.kill(victim, 'SIGKILL');
await gone([victim]);
await new Promise((done) => setTimeout(done, 200));
const after = await Promise.all([9, 10, 11].map(title));
check('after a crash: one new Chrome for all', after.join() === '9,10,11' && chromes().length === 1 && chromes()[0] !== victim, chromes().join());
await shutdown();

const real = process.env.FRAMESMITH_CHROME_PATH;
process.env.FRAMESMITH_CHROME_PATH = '/nowhere/chrome';
const failed = await Promise.all([1, 2].map((n) => title(n).then(() => 'opened', (err: Error) => err.message)));
if (real === undefined) delete process.env.FRAMESMITH_CHROME_PATH; else process.env.FRAMESMITH_CHROME_PATH = real;
check('a Chrome that cannot start fails for everyone waiting', failed.every((m) => m.includes('Failed to launch Chrome')), failed.join(' | ').slice(0, 200));
check('and the next try starts afresh', (await title(12)) === '12' && chromes().length === 1);
const closing = title(13).catch(() => 'closed');
await shutdown();
await closing;
check('shutting down during a render leaves none', chromes().length === 0, chromes().join());
const starting = title(14).catch(() => 'closed');
await shutdown();
await starting;
check('shutting down while Chrome is starting leaves none', chromes().length === 0, chromes().join());

await shutdown();
console.log(allPass ? '\nAll one-browser checks passed.' : '\nSOME TESTS FAILED');
process.exit(allPass ? 0 : 1);
