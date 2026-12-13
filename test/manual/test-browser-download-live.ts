// Phase 37 slice A, live: downloads the real Chrome for Testing build into a
// temp folder, as the first render does on a machine with no browser, then
// renders with it. About 200 MB over the network, so it is manual: run it
// before a release that bumps puppeteer-core, since the unit test serves a
// fake archive and cannot notice a download host or archive layout that changed.
//
// Usage: npx tsx test/manual/test-browser-download-live.ts

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHROME_BUILD, downloadChrome } from '../../src/browser.js';
import { takeScreenshot, shutdown } from '../../src/screenshot.js';

const home = mkdtempSync(join(tmpdir(), 'framesmith-download-live-'));
let ok = true;
try {
  const got = await downloadChrome(join(home, 'browsers'));
  console.log(`PASS  downloaded Chrome ${CHROME_BUILD}: ${got.megabytes} MB in ${got.seconds}s`);

  process.env.FRAMESMITH_CHROME_PATH = got.path;
  const png = await takeScreenshot('<p style="font: 32px sans-serif">framesmith</p>', { width: 320, height: 120 });
  ok = png.length > 500;
  console.log(`${ok ? 'PASS' : 'FAIL'}  renders with it (${png.length} bytes)`);
} catch (err) {
  ok = false;
  console.log(`FAIL  ${(err as Error).message}`);
} finally {
  await shutdown();
  rmSync(home, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
