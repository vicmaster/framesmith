// Phase 37 slice A on the real machine: with neither FRAMESMITH_CHROME_PATH
// nor PUPPETEER_EXECUTABLE_PATH set, framesmith finds a browser on its own
// (an installed one, or one in a cache) and renders with it. No download runs:
// a machine with nothing installed fails here instead, by design, because the
// download is covered offline by test/unit/test-browser.ts and live by
// test/manual/test-browser-download-live.ts.
//
// Usage: npx tsx test/browser/test-find-browser.ts

import '../env.js';
import { searchBrowser, systemDeps } from '../../src/browser.js';
import { takeScreenshot, shutdown } from '../../src/screenshot.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

delete process.env.FRAMESMITH_CHROME_PATH;
delete process.env.PUPPETEER_EXECUTABLE_PATH;

const search = await searchBrowser(systemDeps());
check('finds a browser with no env var set', !!search.found, search.found ? `${search.found.label}: ${search.found.path}` : 'none');

if (search.found) {
  try {
    const png = await takeScreenshot('<p style="font: 32px sans-serif">framesmith</p>', { width: 320, height: 120 });
    check('renders with it', png.length > 500, `${png.length} bytes`);
  } catch (err) {
    check('renders with it', false, (err as Error).message.split('\n')[0]);
  } finally {
    await shutdown();
  }
}

console.log(allPass ? '\nAll find-browser checks passed.' : '\nSome find-browser checks FAILED.');
process.exit(allPass ? 0 : 1);
