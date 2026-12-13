// Phase 37 slice A: framesmith finds a browser instead of downloading one on
// install. Covers the search order on each OS with a faked file system, the
// rule that an env var naming a non-browser never falls through, the error
// listing every place tried, one shared download when nothing is found, the
// real download code against a local server (no network), and a guard that
// nothing depends on the full `puppeteer` package again.
//
// Usage: npx tsx test/unit/test-browser.ts

import { createServer } from 'node:http';
import { crc32 } from 'node:zlib';
import { accessSync, constants, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { Browser as BrowserName, computeExecutablePath, detectBrowserPlatform } from '@puppeteer/browsers';
import {
  CHROME_BUILD, downloadChrome, findBrowser, installedPlaces, notFoundMessage, searchBrowser, takeDownloadNote,
  type Download, type SearchDeps,
} from '../../src/browser.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  // Details only on failure: a passing check's message would read, to the
  // runner, like a test that tried to launch Chrome.
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? ` — ${extra}` : ''}`);
}

/** A machine where only `present` exist, and each cache folder holds the binaries given. */
function fakeDeps(over: Partial<SearchDeps> & { present?: string[]; caches?: Record<string, string[]> } = {}): SearchDeps {
  const present = new Set(over.present ?? []);
  return {
    env: {},
    platform: 'darwin',
    home: '/Users/u',
    framesmithHome: '/Users/u/.framesmith',
    isExecutable: (p) => present.has(p),
    cached: async (dir) => over.caches?.[dir] ?? [],
    ...over,
  };
}

const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MAC_EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';

// --- Env vars ---
{
  const both = await searchBrowser(fakeDeps({
    env: { FRAMESMITH_CHROME_PATH: '/a/chrome', PUPPETEER_EXECUTABLE_PATH: '/b/chrome' },
    present: ['/a/chrome', '/b/chrome', MAC_CHROME],
  }));
  check('FRAMESMITH_CHROME_PATH wins over everything', both.found?.path === '/a/chrome' && both.found.label === 'FRAMESMITH_CHROME_PATH');

  const puppeteerVar = await searchBrowser(fakeDeps({ env: { PUPPETEER_EXECUTABLE_PATH: '/b/chrome' }, present: ['/b/chrome', MAC_CHROME] }));
  check('PUPPETEER_EXECUTABLE_PATH comes next', puppeteerVar.found?.path === '/b/chrome');

  const wrong = await searchBrowser(fakeDeps({ env: { FRAMESMITH_CHROME_PATH: '/nope' }, present: [MAC_CHROME] }));
  check('an env var naming a non-browser never falls through to an installed one',
    wrong.found === null && 'explicit' in wrong && wrong.explicit?.path === '/nope');
  const message = notFoundMessage(wrong);
  check('…and says which var and path', message.startsWith('Failed to launch Chrome for rendering') &&
    message.includes('FRAMESMITH_CHROME_PATH is set to /nope'), message);

  let downloads = 0;
  let threw = '';
  try {
    await findBrowser(fakeDeps({ env: { FRAMESMITH_CHROME_PATH: '/nope' } }), async () => { downloads++; return { path: '/x', megabytes: 1, seconds: 1 }; });
  } catch (err) { threw = (err as Error).message; }
  check('…and never downloads', downloads === 0 && threw.includes('/nope'));
}

// --- Installed browsers, per OS ---
{
  const mac = installedPlaces('darwin', {}, '/Users/u').map((p) => p.label);
  const order = ['Google Chrome', 'Chrome for Testing', 'Chromium', 'Microsoft Edge'];
  check('macOS order: Chrome, Chrome for Testing, Chromium, Edge',
    JSON.stringify([...new Set(mac)]) === JSON.stringify(order), JSON.stringify([...new Set(mac)]));
  check('macOS also looks in ~/Applications',
    installedPlaces('darwin', {}, '/Users/u').some((p) => p.path === '/Users/u/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'));

  const edgeOnly = await searchBrowser(fakeDeps({ present: [MAC_EDGE] }));
  check('finds Edge when it is the only browser', edgeOnly.found?.label === 'Microsoft Edge');
  const chromeFirst = await searchBrowser(fakeDeps({ present: [MAC_EDGE, MAC_CHROME] }));
  check('prefers Chrome over Edge', chromeFirst.found?.path === MAC_CHROME);

  const linux = await searchBrowser(fakeDeps({ platform: 'linux', home: '/home/u', present: ['/usr/bin/chromium'] }));
  check('Linux finds Chromium at /usr/bin/chromium', linux.found?.path === '/usr/bin/chromium' && linux.found.label === 'Chromium');
  check('Linux tries the real Chrome binary before the /usr/bin launcher script',
    installedPlaces('linux', {}, '/home/u')[0].path === '/opt/google/chrome/chrome');
  const both = await searchBrowser(fakeDeps({ platform: 'linux', home: '/home/u', present: ['/usr/bin/google-chrome', '/opt/google/chrome/chrome'] }));
  check('…and picks it when both exist', both.found?.path === '/opt/google/chrome/chrome');

  const winEnv = { PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
  const win = installedPlaces('win32', winEnv, 'C:\\Users\\u');
  check('Windows looks under Program Files, Program Files (x86) and LocalAppData',
    win.filter((p) => p.label === 'Google Chrome').length === 3 && win[0].path.startsWith('C:\\Program Files'));
  check('Windows ends with Edge', win[win.length - 1].label === 'Microsoft Edge' && win[win.length - 1].path.endsWith('msedge.exe'));
}

// --- Caches ---
{
  const ours = '/Users/u/.framesmith/browsers';
  const theirs = '/Users/u/.cache/puppeteer';
  const both = await searchBrowser(fakeDeps({
    caches: { [ours]: ['/ours/chrome'], [theirs]: ['/theirs/chrome'] },
    present: ['/ours/chrome', '/theirs/chrome'],
  }));
  check('a Chrome framesmith downloaded comes before Puppeteer\'s cache', both.found?.path === '/ours/chrome');

  const cache = await searchBrowser(fakeDeps({ caches: { [theirs]: ['/theirs/chrome'] }, present: ['/theirs/chrome'] }));
  check('falls back to Puppeteer\'s cache', cache.found?.label === 'Puppeteer\'s cache');

  const custom = await searchBrowser(fakeDeps({
    env: { PUPPETEER_CACHE_DIR: '/custom' }, caches: { '/custom': ['/c/chrome'] }, present: ['/c/chrome'],
  }));
  check('honours PUPPETEER_CACHE_DIR', custom.found?.path === '/c/chrome');

  const stale = await searchBrowser(fakeDeps({ caches: { [theirs]: ['/gone/chrome'] } }));
  check('a cache entry whose binary is gone is skipped', stale.found === null);
}

// --- Nothing found: the message ---
{
  const none = await searchBrowser(fakeDeps());
  const message = notFoundMessage(none, { dir: '/Users/u/.framesmith/browsers', error: 'getaddrinfo ENOTFOUND' });
  const lines = message.split('\n');
  const at = (text: string) => lines.findIndex((l) => l.includes(text));
  check('names every place it looked, in order',
    at('FRAMESMITH_CHROME_PATH (not set)') < at('PUPPETEER_EXECUTABLE_PATH (not set)') &&
    at('PUPPETEER_EXECUTABLE_PATH (not set)') < at(MAC_CHROME) &&
    at(MAC_CHROME) < at(MAC_EDGE) &&
    at(MAC_EDGE) < at('framesmith\'s downloaded Chrome') &&
    at('framesmith\'s downloaded Chrome') < at('Puppeteer\'s cache') && at(MAC_CHROME) > 0, message);
  check('says why the download failed', message.includes('Downloading Chrome into /Users/u/.framesmith/browsers failed: getaddrinfo ENOTFOUND'));
  check('gives both fixes', message.includes('Install Google Chrome') && message.includes('set FRAMESMITH_CHROME_PATH'));
}

// --- Nothing found: one shared download ---
{
  let calls = 0;
  let dirAsked = '';
  const fake = async (dir: string): Promise<Download> => {
    calls++;
    dirAsked = dir;
    await new Promise((r) => setTimeout(r, 50));
    return { path: '/dl/chrome', megabytes: 150, seconds: 42 };
  };
  const deps = fakeDeps({ framesmithHome: '/tmp-home' });
  const [a, b] = await Promise.all([findBrowser(deps, fake), findBrowser(deps, fake)]);
  check('two renders at once share one download', calls === 1 && a.path === '/dl/chrome' && b.path === '/dl/chrome', `calls ${calls}`);
  check('downloads into <FRAMESMITH_HOME>/browsers', dirAsked === join('/tmp-home', 'browsers'), dirAsked);
  const note = takeDownloadNote();
  check('the next render result says Chrome was downloaded, with size and time',
    !!note && note.includes('downloaded Chrome') && note.includes('150 MB') && note.includes('42s') && note.includes(join('/tmp-home', 'browsers')), note ?? '');
  check('…once', takeDownloadNote() === null);

  let threw = '';
  try {
    await findBrowser(fakeDeps(), async () => { throw new Error('offline'); });
  } catch (err) { threw = (err as Error).message; }
  check('a failed download throws the not-found message with the reason', threw.includes('no browser found') && threw.includes('failed: offline'), threw);
  check('…and leaves no note', takeDownloadNote() === null);
}

// --- The real download code, against a local server ---
/** A zip holding one executable file, stored uncompressed. */
function zipOne(name: string, body: Buffer): Buffer {
  const nameBuf = Buffer.from(name);
  const crc = crc32(body);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18); local.writeUInt32LE(body.length, 22); local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE((3 << 8) | 20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(body.length, 24);
  central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE((0o100755 << 16) >>> 0, 38); central.writeUInt32LE(0, 42);
  const localPart = Buffer.concat([local, nameBuf, body]);
  const centralPart = Buffer.concat([central, nameBuf]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralPart.length, 12); end.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, end]);
}

const platform = detectBrowserPlatform();
if (!platform) {
  console.log('SKIP  real download code: no Chrome for Testing build for this platform');
} else {
  const dir = join(mkdtempSync(join(tmpdir(), 'framesmith-browser-')), 'browsers');
  const binary = computeExecutablePath({ browser: BrowserName.CHROME, buildId: CHROME_BUILD, cacheDir: dir, platform });
  const inner = relative(join(dir, 'chrome', `${platform}-${CHROME_BUILD}`), binary).split('\\').join('/');
  const archive = zipOne(inner, Buffer.from('#!/bin/sh\necho fake chrome\n'));
  const requested: string[] = [];
  const server = createServer((req, res) => {
    requested.push(req.url ?? '');
    res.writeHead(200, { 'content-type': 'application/zip', 'content-length': archive.length });
    res.end(archive);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const logged: string[] = [];
  try {
    const got = await downloadChrome(dir, { baseUrl: `http://127.0.0.1:${port}`, log: (l) => logged.push(l) });
    check('downloads the build puppeteer-core was made for', requested.some((u) => u.includes(CHROME_BUILD)), requested.join(', '));
    check('unpacks it into the folder given', got.path === binary && existsSync(binary) && statSync(binary).isFile(), got.path);
    let executable = true;
    try { if (process.platform !== 'win32') accessSync(binary, constants.X_OK); } catch { executable = false; }
    check('…as an executable', executable);
    check('says what it is doing and that it is one time', logged[0]?.includes('downloading Chrome') && logged[0].includes('once'), logged[0]);

    const after = await searchBrowser({
      ...fakeDeps({ framesmithHome: join(dir, '..') }),
      isExecutable: (p) => p === binary && existsSync(p),
      cached: async (d) => (d === dir ? [binary] : []),
    });
    check('a later search finds the downloaded Chrome', after.found?.path === binary);
  } catch (err) {
    check('real download code ran', false, (err as Error).message);
  } finally {
    server.close();
  }
}

// --- Guard: nothing depends on the full puppeteer package ---
{
  const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf-8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  check('package.json depends on puppeteer-core, not puppeteer',
    !pkg.dependencies?.puppeteer && !pkg.devDependencies?.puppeteer && !!pkg.dependencies?.['puppeteer-core']);

  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);
  const offenders = ['src', 'test', 'scripts'].flatMap((d) => files(resolve(d)))
    .filter((f) => /from ['"]puppeteer['"]|import\(['"]puppeteer['"]\)/.test(readFileSync(f, 'utf-8')));
  check('no file imports `puppeteer`', offenders.length === 0, offenders.join(', '));

  const launches = ['src', 'test', 'scripts'].flatMap((d) => files(resolve(d)))
    .filter((f) => /puppeteer\.launch\(/.test(readFileSync(f, 'utf-8')))
    .map((f) => relative(resolve('.'), f));
  check('only src/browser.ts and src/screenshot.ts call puppeteer.launch',
    launches.every((f) => f === join('src', 'browser.ts') || f === join('src', 'screenshot.ts')), launches.join(', '));
}

console.log(allPass ? '\nAll browser checks passed.' : '\nSome browser checks FAILED.');
process.exit(allPass ? 0 : 1);
